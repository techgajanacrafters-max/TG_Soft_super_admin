
import "server-only";

import {
  FieldPath,
  Timestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase/admin";
import { OWNER_COLLECTION } from "@/lib/owners/schema";
import { PAYMENT_COLLECTION } from "@/lib/payments/schema";
import {
  SUBSCRIPTION_COLLECTION,
  SUBSCRIPTION_HISTORY_COLLECTION,
} from "@/lib/subscriptions/schema";
import type { DashboardPayload } from "@/types/dashboard";
import type { DashboardDateRange } from "./date-range";
import { aggregateDashboardData } from "./aggregation";
import { readDashboardHistoryDocuments } from "./history-query";

const MAX_DASHBOARD_RECORDS = 10_000;
const PAGE_SIZE = 500;

async function readAllDocuments(
  collection: FirebaseFirestore.CollectionReference,
  fields: string[],
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const documents: QueryDocumentSnapshot<DocumentData>[] = [];

  let query = collection
    .select(...fields)
    .orderBy(FieldPath.documentId())
    .limit(PAGE_SIZE);

  while (true) {
    const page = await query.get();

    documents.push(...page.docs);

    if (documents.length > MAX_DASHBOARD_RECORDS) {
      throw new Error(
        `The ${collection.id} collection exceeds the supported ${MAX_DASHBOARD_RECORDS} dashboard records.`,
      );
    }

    if (page.size < PAGE_SIZE) return documents;

    query = collection
      .select(...fields)
      .orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_SIZE);
  }
}

async function readOwnerAuthStatuses(
  uids: string[],
): Promise<Map<string, boolean | null>> {
  const auth = getAdminAuth();

  if (!auth) {
    throw new Error("Firebase Admin Auth is not configured.");
  }

  const statuses = new Map<string, boolean | null>();

  for (let offset = 0; offset < uids.length; offset += 1000) {
    const result = await auth.getUsers(
      uids.slice(offset, offset + 1000).map((uid) => ({ uid })),
    );

    for (const user of result.users) {
      statuses.set(user.uid, user.disabled);
    }

    for (const missing of result.notFound) {
      if ("uid" in missing) {
        statuses.set(missing.uid, null);
      }
    }
  }

  return statuses;
}

function ownerShopId(
  documentId: string,
  data: DocumentData,
): string {
  if (typeof data.uid === "string" && data.uid !== documentId) {
    throw new Error(
      `Owner profile ${documentId} does not match its Firebase UID.`,
    );
  }

  return typeof data.shopId === "string" && data.shopId
    ? data.shopId
    : typeof data.businessId === "string" && data.businessId
      ? data.businessId
      : typeof data.ownerId === "string" && data.ownerId
        ? data.ownerId
        : documentId;
}

/**
 * Returns null only when the subscription belongs to an owner
 * whose profile no longer exists.
 *
 * This can happen when an owner has been permanently removed
 * but an old subscription document remains.
 *
 * Invalid document identity and Shop ID mismatches still throw.
 */
function validateSubscriptionOwner(
  document: QueryDocumentSnapshot<DocumentData>,
  owners: Map<string, { shopId: string }>,
): string | null {
  const data = document.data();

  const uid =
    typeof data.ownerUid === "string"
      ? data.ownerUid
      : document.id;

  if (document.id !== uid) {
    throw new Error(
      `Subscription ${document.id} does not match its owner UID.`,
    );
  }

  const owner = owners.get(uid);

  if (!owner) {
    console.warn(
      "[Dashboard] Skipping orphan subscription. Its owner profile does not exist.",
      {
        subscriptionId: document.id,
        ownerUid: uid,
      },
    );

    return null;
  }

  if (
    typeof data.shopId !== "string" ||
    data.shopId !== owner.shopId
  ) {
    throw new Error(
      `Subscription ${document.id} has a Shop ID that does not match its owner profile.`,
    );
  }

  return uid;
}

export async function getDashboardPayload(
  range: DashboardDateRange,
): Promise<DashboardPayload> {
  const db = getAdminFirestore();

  if (!db) {
    throw new Error(
      "Firebase Admin SDK is not configured for the target project.",
    );
  }

  const collectionNames = new Set(
    (await db.listCollections()).map((collection) => collection.id),
  );

  const ownersAvailable = collectionNames.has(OWNER_COLLECTION);
  const subscriptionsAvailable = collectionNames.has(
    SUBSCRIPTION_COLLECTION,
  );
  const historyAvailable = collectionNames.has(
    SUBSCRIPTION_HISTORY_COLLECTION,
  );
  const paymentsAvailable = collectionNames.has(PAYMENT_COLLECTION);

  const ownerDocuments = ownersAvailable
    ? await readAllDocuments(
        db.collection(OWNER_COLLECTION),
        [
          "uid",
          "shopId",
          "businessId",
          "ownerId",
          "createdAt",
          "accountStatus",
        ],
      )
    : [];

  const authStatuses = await readOwnerAuthStatuses(
    ownerDocuments.map((document) => document.id),
  );

  const owners = ownerDocuments.map((document) => {
    const data = document.data();

    return {
      uid: document.id,
      shopId: ownerShopId(document.id, data),
      createdAt: data.createdAt,
      accountStatus: data.accountStatus,
      authDisabled: authStatuses.get(document.id) ?? null,
    };
  });

  const ownerMappings = new Map(
    owners.map((owner) => [
      owner.uid,
      { shopId: owner.shopId },
    ]),
  );

  const subscriptionDocuments = subscriptionsAvailable
    ? await readAllDocuments(
        db.collection(SUBSCRIPTION_COLLECTION),
        [
          "ownerUid",
          "shopId",
          "status",
          "expiresAt",
          "renewalAt",
          "planId",
          "planSnapshot",
        ],
      )
    : [];

  const subscriptions: {
    uid: string;
    data: DocumentData;
  }[] = [];

  for (const document of subscriptionDocuments) {
    const uid = validateSubscriptionOwner(
      document,
      ownerMappings,
    );

    // Do not include subscriptions belonging to deleted owners.
    if (uid === null) {
      continue;
    }

    subscriptions.push({
      uid,
      data: document.data(),
    });
  }

  let historyDocuments: QueryDocumentSnapshot<DocumentData>[] = [];

  if (historyAvailable) {
    const history = db.collection(SUBSCRIPTION_HISTORY_COLLECTION);

    const stringFrom = `${range.fromDate}T00:00:00`;

    const stringTo =
      `${new Date(range.toExclusive).toISOString().slice(0, 10)}T00:00:00`;

    const [timestampRecords, stringRecords] = await Promise.all([
      readDashboardHistoryDocuments(
        history
          .where(
            "timestamp",
            ">=",
            Timestamp.fromDate(range.from),
          )
          .where(
            "timestamp",
            "<",
            Timestamp.fromDate(range.toExclusive),
          )
          .select("ownerUid", "action", "timestamp"),
      ),

      readDashboardHistoryDocuments(
        history
          .where("timestamp", ">=", stringFrom)
          .where("timestamp", "<", stringTo)
          .select("ownerUid", "action", "timestamp"),
      ),
    ]);

    const unique = new Map<
      string,
      QueryDocumentSnapshot<DocumentData>
    >();

    for (const document of [
      ...timestampRecords,
      ...stringRecords,
    ]) {
      unique.set(document.id, document);
    }

    historyDocuments = [...unique.values()];
  }

  const paymentDocuments = paymentsAvailable
    ? await readAllDocuments(
        db.collection(PAYMENT_COLLECTION),
        [
          "amount",
          "status",
          "paymentMethod",
          "paymentReference",
          "transactionReference",
          "paymentDate",
          "createdAt",
          "ownerUid",
          "ownerName",
          "businessName",
          "shopId",
          "isDeleted",
        ],
      )
    : [];

  const payments = paymentDocuments
    .filter((doc) => doc.data().isDeleted !== true)
    .map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      amount: typeof data.amount === "number" ? data.amount : Number(data.amount) || 0,
      status: typeof data.status === "string" ? data.status : "completed",
      paymentMethod: typeof data.paymentMethod === "string" ? data.paymentMethod : "other",
      paymentReference: typeof data.paymentReference === "string" ? data.paymentReference : doc.id,
      transactionReference: typeof data.transactionReference === "string" ? data.transactionReference : "",
      paymentDate: data.paymentDate,
      createdAt: data.createdAt,
      ownerUid: typeof data.ownerUid === "string" ? data.ownerUid : "",
      ownerName: typeof data.ownerName === "string" ? data.ownerName : "",
      businessName: typeof data.businessName === "string" ? data.businessName : "",
      shopId: typeof data.shopId === "string" ? data.shopId : "",
    };
  });

  const aggregated = aggregateDashboardData({
    ownersAvailable,
    subscriptionsAvailable,
    paymentsAvailable,
    range,
    owners,
    subscriptions,
    history: historyDocuments.map((document) => ({
      id: document.id,
      data: document.data(),
    })),
    payments,
    now: new Date(),
  });

  return {
    range: {
      preset: range.preset,
      fromDate: range.fromDate,
      toDate: range.toDate,
    },
    ...aggregated,
  };
}
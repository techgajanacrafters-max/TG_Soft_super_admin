import "server-only";

import {
  FieldPath,
  Timestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";
import { getAdminAuth, getAdminFirestore, getAdminStorage } from "@/lib/firebase/admin";
import { OWNER_COLLECTION } from "@/lib/owners/schema";
import { PAYMENT_COLLECTION } from "@/lib/payments/schema";
import { INVOICE_COLLECTION, calculateInvoiceTotals } from "@/lib/invoices/schema";
import { SUBSCRIPTION_PLAN_COLLECTION } from "@/lib/subscription-plans/schema";
import {
  SUBSCRIPTION_COLLECTION,
  effectiveSubscriptionStatus,
  isStoredSubscriptionStatus,
  parseDate,
} from "@/lib/subscriptions/schema";
import {
  buildReportsPayload,
  type RawReportInvoice,
  type RawReportOwner,
  type RawReportPayment,
  type RawReportSubscription,
} from "./aggregation";
import type { ReportDatePreset, ReportsPayload } from "./types";

const PAGE_SIZE = 500;
const MAX_REPORT_RECORDS = 10_000;

async function readAllDocuments(
  collection: FirebaseFirestore.CollectionReference,
  fields?: string[],
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const documents: QueryDocumentSnapshot<DocumentData>[] = [];
  let baseQuery: FirebaseFirestore.Query = collection;
  if (fields && fields.length > 0) {
    baseQuery = baseQuery.select(...fields);
  }

  let query = baseQuery.orderBy(FieldPath.documentId()).limit(PAGE_SIZE);

  while (true) {
    const page = await query.get();
    documents.push(...page.docs);

    if (documents.length > MAX_REPORT_RECORDS) {
      throw new Error(
        `The ${collection.id} collection exceeds the supported ${MAX_REPORT_RECORDS} report records.`,
      );
    }

    if (page.size < PAGE_SIZE) return documents;

    query = baseQuery
      .orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_SIZE);
  }
}

async function readOwnerAuthStatuses(
  uids: string[],
): Promise<Map<string, boolean | null>> {
  const statuses = new Map<string, boolean | null>();
  if (uids.length === 0) return statuses;

  const auth = getAdminAuth();
  if (!auth) return statuses;

  for (let offset = 0; offset < uids.length; offset += 1000) {
    try {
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
    } catch (err) {
      console.warn("[Reports] Could not fetch Firebase Auth statuses for owners:", err);
    }
  }

  return statuses;
}

function toDateOrNull(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    const d = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function resolveAccountStatus(
  rawStatus: unknown,
  authDisabled: boolean | null,
): "active" | "inactive" | "unknown" {
  if (rawStatus === "active" || rawStatus === "inactive") {
    return rawStatus;
  }
  if (authDisabled === false) return "active";
  if (authDisabled === true) return "inactive";
  return "unknown";
}

function countByShop(docs: QueryDocumentSnapshot<DocumentData>[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const doc of docs) {
    const d = doc.data();
    if (d.isDeleted === true) continue;
    const shopId = typeof d.shopId === "string" && d.shopId ? d.shopId : "";
    if (!shopId) continue;
    counts.set(shopId, (counts.get(shopId) ?? 0) + 1);
  }
  return counts;
}

async function readStorageUsage(
  ownerUidFilter: string | null,
  ownerShopId: string | null,
): Promise<{ available: boolean; totalBytes: number; fileCount: number; note: string }> {
  const storage = getAdminStorage();
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
    "";

  if (!storage || !bucketName) {
    return {
      available: false,
      totalBytes: 0,
      fileCount: 0,
      note: "Firebase Storage bucket is not configured.",
    };
  }

  try {
    const bucket = storage.bucket(bucketName);
    let totalBytes = 0;
    let fileCount = 0;
    let pageToken: string | undefined;

    for (let page = 0; page < 5; page += 1) {
      const [files, nextQuery] = await bucket.getFiles({
        autoPaginate: false,
        maxResults: 1000,
        pageToken,
      });

      for (const file of files) {
        if (ownerUidFilter) {
          const matchesUid = file.name.includes(ownerUidFilter);
          const matchesShop = ownerShopId ? file.name.includes(ownerShopId) : false;
          if (!matchesUid && !matchesShop) continue;
        }
        const size = Number(file.metadata?.size ?? 0);
        if (Number.isFinite(size) && size >= 0) {
          totalBytes += size;
        }
        fileCount += 1;
      }

      pageToken = (nextQuery as { pageToken?: string } | undefined)?.pageToken;
      if (!pageToken) break;
    }

    return {
      available: true,
      totalBytes,
      fileCount,
      note: ownerUidFilter
        ? `${fileCount} file${fileCount === 1 ? "" : "s"} matched for selected owner in ${bucketName}`
        : `${fileCount} file${fileCount === 1 ? "" : "s"} in ${bucketName}`,
    };
  } catch (err) {
    console.warn("[Reports] Could not read Firebase Storage bucket usage:", err);
    return {
      available: false,
      totalBytes: 0,
      fileCount: 0,
      note: "Storage bucket could not be read with current permissions.",
    };
  }
}

export async function getReportsPayload(options: {
  preset: ReportDatePreset;
  from: Date | null;
  to: Date | null;
  ownerUidFilter: string | null;
}): Promise<ReportsPayload> {
  const db = getAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin Firestore is not configured.");
  }

  const now = new Date();
  const collectionNames = new Set(
    (await db.listCollections()).map((col) => col.id),
  );

  const collectionsAvailable = {
    owners: collectionNames.has(OWNER_COLLECTION),
    subscriptions: collectionNames.has(SUBSCRIPTION_COLLECTION),
    plans: collectionNames.has(SUBSCRIPTION_PLAN_COLLECTION),
    invoices: collectionNames.has(INVOICE_COLLECTION),
    payments: collectionNames.has(PAYMENT_COLLECTION),
    employees: collectionNames.has("employees"),
    products: collectionNames.has("products"),
    attendance: collectionNames.has("attendance_records"),
  };

  const [
    ownerDocs,
    subDocs,
    invoiceDocs,
    paymentDocs,
    employeeDocs,
    productDocs,
    attendanceDocs,
  ] = await Promise.all([
    collectionsAvailable.owners ? readAllDocuments(db.collection(OWNER_COLLECTION)) : Promise.resolve([]),
    collectionsAvailable.subscriptions ? readAllDocuments(db.collection(SUBSCRIPTION_COLLECTION)) : Promise.resolve([]),
    collectionsAvailable.invoices ? readAllDocuments(db.collection(INVOICE_COLLECTION)) : Promise.resolve([]),
    collectionsAvailable.payments ? readAllDocuments(db.collection(PAYMENT_COLLECTION)) : Promise.resolve([]),
    collectionsAvailable.employees ? readAllDocuments(db.collection("employees"), ["shopId", "isDeleted"]) : Promise.resolve([]),
    collectionsAvailable.products ? readAllDocuments(db.collection("products"), ["shopId", "isDeleted"]) : Promise.resolve([]),
    collectionsAvailable.attendance ? readAllDocuments(db.collection("attendance_records"), ["shopId", "isDeleted"]) : Promise.resolve([]),
  ]);

  const authStatuses = await readOwnerAuthStatuses(ownerDocs.map((d) => d.id));

  const owners: RawReportOwner[] = [];
  const ownerMap = new Map<string, RawReportOwner>();
  const shopToOwnerMap = new Map<string, string>();

  for (const doc of ownerDocs) {
    const d = doc.data();
    const uid = typeof d.uid === "string" && d.uid ? d.uid : doc.id;
    const shopId =
      typeof d.shopId === "string" && d.shopId
        ? d.shopId
        : typeof d.businessId === "string" && d.businessId
          ? d.businessId
          : doc.id;
    const authDisabled = authStatuses.get(doc.id) ?? null;

    const owner: RawReportOwner = {
      uid,
      shopId,
      ownerName: String(d.ownerName || d.name || d.displayName || "—"),
      businessName: String(d.businessName || d.shopName || "—"),
      email: String(d.email || ""),
      mobileNumber: String(d.mobileNumber || d.phone || d.mobile || d.phoneNumber || ""),
      createdAt: toDateOrNull(d.createdAt),
      accountStatus: resolveAccountStatus(d.accountStatus, authDisabled),
      authDisabled,
    };

    owners.push(owner);
    ownerMap.set(uid, owner);
    if (shopId) shopToOwnerMap.set(shopId, uid);
  }

  const subscriptions: RawReportSubscription[] = [];
  for (const doc of subDocs) {
    const d = doc.data();
    const ownerUid = typeof d.ownerUid === "string" && d.ownerUid ? d.ownerUid : doc.id;
    // Skip orphan subscriptions whose owner profile was deleted
    if (!ownerMap.has(ownerUid)) continue;

    const storedStatus = isStoredSubscriptionStatus(d.status) ? d.status : "pending";
    const status = effectiveSubscriptionStatus(storedStatus, d.expiresAt, now);
    const snapshot = (d.planSnapshot && typeof d.planSnapshot === "object") ? d.planSnapshot : null;

    subscriptions.push({
      ownerUid,
      shopId: String(d.shopId || ownerMap.get(ownerUid)?.shopId || doc.id),
      planId: String(d.planId || snapshot?.id || "unknown"),
      planName: String(snapshot?.name || d.planId || "Unknown Plan"),
      status,
      startAt: parseDate(d.startAt),
      expiresAt: parseDate(d.expiresAt),
      renewalAt: parseDate(d.renewalAt),
      priceAmount: typeof snapshot?.priceAmount === "number" ? snapshot.priceAmount : null,
      currencyCode: String(snapshot?.currencyCode || "INR"),
      limits: snapshot?.limits
        ? {
            employees: typeof snapshot.limits.employees === "number" ? snapshot.limits.employees : null,
            products: typeof snapshot.limits.products === "number" ? snapshot.limits.products : null,
            monthlyInvoices: typeof snapshot.limits.monthlyInvoices === "number" ? snapshot.limits.monthlyInvoices : null,
          }
        : null,
    });
  }

  const invoices: RawReportInvoice[] = [];
  for (const doc of invoiceDocs) {
    const d = doc.data();
    if (d.isDeleted === true) continue;

    const isSuperAdmin = d.createdBy === "super_admin" || d.creatorRole === "super_admin";
    const createdBy = isSuperAdmin ? "super_admin" : "owner";

    let ownerUid = String(d.ownerUid || d.userId || d.ownerId || "");
    if (!ownerUid && typeof d.shopId === "string" && shopToOwnerMap.has(d.shopId)) {
      ownerUid = shopToOwnerMap.get(d.shopId)!;
    }

    const ownerMeta = ownerMap.get(ownerUid);
    const items = Array.isArray(d.items) ? d.items : [];
    const totals = calculateInvoiceTotals(items, Number(d.discount) || 0, Number(d.gst) || 0);
    const grandTotal = Number.isFinite(Number(d.grandTotal))
      ? Number(d.grandTotal)
      : totals.grandTotal;

    invoices.push({
      id: doc.id,
      invoiceNumber: String(d.invoiceNumber || doc.id),
      ownerUid,
      shopId: String(d.shopId || ownerMeta?.shopId || "—"),
      ownerName: String(d.ownerName || ownerMeta?.ownerName || "—"),
      businessName: String(d.businessName || ownerMeta?.businessName || "—"),
      customerName: String(d.customerName || "Walk-in Customer"),
      customerPhone: String(d.customerPhone || "—"),
      date: toDateOrNull(d.date || d.createdAt),
      createdBy,
      paymentMethod: String(d.paymentMethod || "Cash"),
      paymentStatus: String(d.paymentStatus || "completed"),
      grandTotal,
    });
  }

  const payments: RawReportPayment[] = [];
  for (const doc of paymentDocs) {
    const d = doc.data();
    if (d.isDeleted === true) continue;

    const ownerUid = String(d.ownerUid || "");
    const ownerMeta = ownerMap.get(ownerUid);

    payments.push({
      id: doc.id,
      paymentReference: String(d.paymentReference || doc.id),
      ownerUid,
      shopId: String(d.shopId || ownerMeta?.shopId || "—"),
      ownerName: String(d.ownerName || ownerMeta?.ownerName || "—"),
      businessName: String(d.businessName || ownerMeta?.businessName || "—"),
      planName: d.planName ? String(d.planName) : null,
      amount: Number(d.amount || 0),
      currency: String(d.currency || "INR"),
      paymentMethod: String(d.paymentMethod || "other"),
      paymentDate: toDateOrNull(d.paymentDate || d.createdAt),
      transactionReference: String(d.transactionReference || "—"),
      status: String(d.status || "completed"),
    });
  }

  const usage = {
    employeesByShop: countByShop(employeeDocs),
    productsByShop: countByShop(productDocs),
    attendanceByShop: countByShop(attendanceDocs),
  };

  const filteredOwnerShopId = options.ownerUidFilter
    ? (ownerMap.get(options.ownerUidFilter)?.shopId ?? null)
    : null;
  const storageUsage = await readStorageUsage(options.ownerUidFilter, filteredOwnerShopId);

  return buildReportsPayload({
    now,
    preset: options.preset,
    from: options.from,
    to: options.to,
    ownerUidFilter: options.ownerUidFilter,
    collectionsAvailable,
    owners,
    subscriptions,
    invoices,
    payments,
    usage,
    storageUsage,
  });
}

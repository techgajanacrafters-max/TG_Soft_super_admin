
import { FieldPath, FieldValue, type DocumentData, type QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase/admin";
import {
  OWNER_COLLECTION,
  OWNER_REMOVAL_JOB_COLLECTION,
  toOwnerProfile,
} from "@/lib/owners/schema";
import {
  effectiveSubscriptionStatus,
  expiryFrom,
  isStoredSubscriptionStatus,
  paymentAttestation,
  parseDate,
  SUBSCRIPTION_COLLECTION,
  SUBSCRIPTION_HISTORY_COLLECTION,
  type StoredSubscriptionStatus,
  type SubscriptionPlanSnapshot,
} from "@/lib/subscriptions/schema";
import { validateSubscriptionPlan, type SubscriptionPlanInput } from "@/lib/subscription-plans/schema";
import {
  PAYMENT_COLLECTION,
  PAYMENT_COUNTER_COLLECTION,
  PAYMENT_COUNTER_DOC,
  formatReceiptSequence,
  generatePaymentReceiptNumber,
} from "@/lib/payments/schema";

export const dynamic = "force-dynamic";
const PAGE_LIMIT = 500;
const MAX_RECORDS = 10_000;

export async function GET(request: Request) {
  const { response } = await requireSuperAdmin();
  if (response) return response;

  const params = new URL(request.url).searchParams;
  const page = Number(params.get("page") ?? "1");
  const pageSize = Number(params.get("pageSize") ?? "20");
  const query = (params.get("q") ?? "").trim().toLocaleLowerCase();
  const status = params.get("status") ?? "all";
  const planId = params.get("planId") ?? "";

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100 ||
    query.length > 120 ||
    !["all", "pending", "active", "expiringSoon", "expired"].includes(status)
  ) {
    return apiError("Subscription filters are invalid.", 400);
  }

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    const docs = await readAll(db.collection(SUBSCRIPTION_COLLECTION));
    const now = new Date();

    const candidates: SubscriptionCandidate[] = docs.map((doc) => {
      const data = doc.data();
      const ownerUid = typeof data.ownerUid === "string" ? data.ownerUid : doc.id;

      if (
        doc.id !== ownerUid ||
        typeof data.shopId !== "string" ||
        typeof data.planId !== "string" ||
        !isStoredSubscriptionStatus(data.status)
      ) {
        throw new Error(
          `Subscription ${doc.id} has an invalid owner, shop, plan, or status reference.`
        );
      }

      return {
        doc,
        ownerUid,
        shopId: data.shopId,
        planId: data.planId,
        status: effectiveSubscriptionStatus(data.status, data.expiresAt, now),
        expiresAt: iso(data.expiresAt),
      };
    });

    const statusAndPlanFiltered = candidates.filter((candidate) =>
      (status === "all" || candidate.status === status) &&
      (!planId || candidate.planId === planId)
    );

    // Load owner profiles before pagination so missing owner profiles
    // cannot cause the entire subscriptions list to fail.
    const ownerProfiles = await loadOwnerProfiles(statusAndPlanFiltered, db);

    const validSubscriptions: SubscriptionCandidate[] = [];

    for (const candidate of statusAndPlanFiltered) {
      const owner = ownerProfiles.get(candidate.ownerUid);

      // An orphan subscription should not break the entire list.
      // Keep the Firestore record untouched; only exclude it from this response.
      if (!owner) {
        console.warn(
          "[Subscriptions API] Skipping subscription with missing owner profile.",
          {
            ownerUid: candidate.ownerUid,
            shopId: candidate.shopId,
            planId: candidate.planId,
          }
        );
        continue;
      }

      // A mismatched Shop ID is a data-integrity issue and must remain an error.
      if (candidate.shopId !== owner.shopId) {
        throw new Error(
          `Subscription ${candidate.ownerUid} has a Shop ID that does not match the owner profile.`
        );
      }

      // Apply text search only after confirming that the owner profile exists.
      if (
        query &&
        ![
          owner.ownerName,
          owner.businessName,
          owner.email,
          owner.shopId,
        ].some((value) => value.toLocaleLowerCase().includes(query))
      ) {
        continue;
      }

      validSubscriptions.push(candidate);
    }

    validSubscriptions.sort((left, right) =>
      (right.expiresAt ?? "").localeCompare(left.expiresAt ?? "")
    );

    const offset = (page - 1) * pageSize;
    const pageCandidates = validSubscriptions.slice(offset, offset + pageSize);

    const subscriptions = pageCandidates.map((candidate) => {
      const owner = ownerProfiles.get(candidate.ownerUid);

      // Defensive check: every candidate here must have a valid owner profile.
      if (!owner) {
        throw new Error(
          `Owner profile unexpectedly missing while mapping subscription ${candidate.ownerUid}.`
        );
      }

      const data = candidate.doc.data();
      const planSnapshot = isRecord(data.planSnapshot)
        ? data.planSnapshot
        : null;

      return {
        ownerUid: candidate.ownerUid,
        ownerName: owner.ownerName,
        businessName: owner.businessName,
        email: owner.email,
        shopId: candidate.shopId,
        planId: candidate.planId,
        planName:
          typeof planSnapshot?.name === "string"
            ? planSnapshot.name
            : candidate.planId,
        status: candidate.status,
        startAt: iso(data.startAt),
        expiresAt: candidate.expiresAt,
        renewalAt: iso(data.renewalAt),
        version: typeof data.version === "number" ? data.version : 0,
      };
    });

    return NextResponse.json(
      {
        subscriptions,
        total: validSubscriptions.length,
        page,
        pageSize,
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error(
      "[Subscriptions API] Could not load subscription records.",
      error
    );
    return apiError("Subscription records could not be loaded.", 500);
  }
}

export async function PATCH(request: Request) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  if (Number(request.headers.get("content-length") ?? "0") > 20_000) {
    return apiError("Subscription payload is too large.", 413);
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return apiError("Request body must be valid JSON.", 400);
  }

  if (
    !isRecord(body) ||
    typeof body.ownerUid !== "string" ||
    !["activate", "renew", "changePlan", "extendExpiry"].includes(String(body.action))
  ) {
    return apiError("Subscription action is invalid.", 400);
  }

  const result = await updateSubscription({
    ownerUid: body.ownerUid,
    action: body.action as SubscriptionAction,
    planId: typeof body.planId === "string" ? body.planId : undefined,
    days: typeof body.days === "number" ? body.days : undefined,
    expectedVersion:
      typeof body.expectedVersion === "number" ? body.expectedVersion : -1,
    paymentReference: body.paymentReference,
    paymentVerified: body.paymentVerified,
    admin,
  });

  return result instanceof NextResponse
    ? result
    : NextResponse.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
}

async function updateSubscription(input: {
  ownerUid: string;
  action: SubscriptionAction;
  planId?: string;
  days?: number;
  expectedVersion: number;
  paymentReference?: unknown;
  paymentVerified?: unknown;
  admin: { uid: string; email: string | null };
}) {
  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  if (
    !/^[A-Za-z0-9_-]{1,128}$/.test(input.ownerUid) ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 0
  ) {
    return apiError("Subscription operation is invalid.", 400);
  }

  const paidActions: SubscriptionAction[] = [
    "activate",
    "renew",
    "changePlan",
    "extendExpiry",
  ];

  const paymentReference = paidActions.includes(input.action)
    ? paymentAttestation(input.paymentReference)
    : null;

  if (
    paidActions.includes(input.action) &&
    (input.paymentVerified !== true || !paymentReference)
  ) {
    return apiError(
      "Verify payment and provide its reference before this subscription change.",
      400
    );
  }

  if (
    input.action === "extendExpiry" &&
    (!Number.isSafeInteger(input.days) ||
      (input.days ?? 0) < 1 ||
      (input.days ?? 0) > 3650)
  ) {
    return apiError(
      "Expiry extension must be between 1 and 3650 whole days.",
      400
    );
  }

  if (
    input.action === "changePlan" &&
    (!input.planId || !/^plan-[1-3]$/.test(input.planId))
  ) {
    return apiError("Select a valid subscription plan.", 400);
  }

  const auth = getAdminAuth();
  if (!auth) return apiError("Firebase Admin Auth is not configured.", 503);

  const ownerRef = db.collection(OWNER_COLLECTION).doc(input.ownerUid);
  const subscriptionRef = db.collection(SUBSCRIPTION_COLLECTION).doc(input.ownerUid);
  const removalJobRef = db.collection(OWNER_REMOVAL_JOB_COLLECTION).doc(input.ownerUid);
  const historyRef = db.collection(SUBSCRIPTION_HISTORY_COLLECTION).doc();

  const planRef =
    input.action === "changePlan" && input.planId
      ? db.collection("super_admin_subscription_plans").doc(input.planId)
      : null;

  let accountAccessChange: {
    uid: string;
    previousDisabled: boolean;
    nextDisabled: boolean;
    holdReason: string;
    changed: boolean;
  } | null = null;

  const actionTime = new Date();
  const timestamp = Timestamp.fromDate(actionTime);

  if (["activate", "renew"].includes(input.action)) {
    try {
      const owner = await ownerRef.get();
      const ownerData = owner.data();

      if (!owner.exists || !ownerData) {
        return apiError("Owner was not found.", 404);
      }

      const holdReason = ownerData.accessHoldReason;

      const shouldEnable =
        (input.action === "activate" && holdReason === "subscription_pending") ||
        (input.action === "renew" && holdReason === "subscription_pending");

      if (shouldEnable) {
        const authUser = await auth.getUser(input.ownerUid);
        const nextDisabled = false;
        const changed = authUser.disabled !== nextDisabled;

        accountAccessChange = {
          uid: input.ownerUid,
          previousDisabled: authUser.disabled,
          nextDisabled,
          holdReason,
          changed,
        };

        if (changed) {
          await auth.updateUser(input.ownerUid, { disabled: nextDisabled });
        }
      }
    } catch (error) {
      const code = errorCode(error);

      if (code === "auth/insufficient-permission") {
        return apiError(
          "Firebase Auth user-update permission is not granted to the server identity.",
          403
        );
      }

      console.error(
        "[Subscriptions API] Could not prepare owner access for subscription activation.",
        code
      );

      return apiError(
        "Owner access could not be prepared for subscription activation.",
        502
      );
    }
  }

  try {
    const result = await db.runTransaction(async (transaction) => {
      const counterRef = db.collection(PAYMENT_COUNTER_COLLECTION).doc(PAYMENT_COUNTER_DOC);
      const refs = [ownerRef, subscriptionRef, removalJobRef];
      if (planRef) refs.push(planRef);
      if (paymentReference) refs.push(counterRef);

      const snapshots = await Promise.all(
        refs.map((ref) => transaction.get(ref))
      );

      const ownerSnapshot = snapshots[0];
      const currentSnapshot = snapshots[1];
      const removalJobSnapshot = snapshots[2];
      const requestedPlanSnapshot = planRef ? snapshots[3] : null;
      const counterSnapshot = paymentReference ? snapshots[refs.length - 1] : null;

      if (removalJobSnapshot.exists) {
        throw new OperationError("OWNER_REMOVAL_IN_PROGRESS");
      }

      if (!ownerSnapshot.exists || !ownerSnapshot.data()) {
        throw new OperationError("OWNER_NOT_FOUND");
      }

      const owner = ownerSnapshot.data()!;
      const ownerUid =
        typeof owner.uid === "string" ? owner.uid : ownerSnapshot.id;

      const shopId =
        typeof owner.shopId === "string"
          ? owner.shopId
          : typeof owner.businessId === "string"
            ? owner.businessId
            : typeof owner.ownerId === "string"
              ? owner.ownerId
              : ownerUid;

      if (ownerUid !== input.ownerUid) {
        throw new OperationError("OWNER_MISMATCH");
      }

      if (
        currentSnapshot.exists &&
        currentSnapshot.get("ownerUid") !== ownerUid
      ) {
        throw new OperationError("SUBSCRIPTION_OWNER_MISMATCH");
      }

      const current = currentSnapshot.data() as SubscriptionData | undefined;

      if (current && !isStoredSubscriptionStatus(current.status)) {
        throw new OperationError("INVALID_STORED_STATUS");
      }

      if (!current) {
        throw new OperationError("SUBSCRIPTION_NOT_FOUND");
      }

      if (current.version !== input.expectedVersion) {
        throw new OperationError("VERSION_CONFLICT");
      }

      const needsNewPlan = input.action === "changePlan";
      let chosenPlan: SubscriptionPlanSnapshot | null = null;
      let chosenPlanVersion: number | null = null;

      if (needsNewPlan) {
        const storedPlan = requestedPlanSnapshot?.data();

        const validated =
          storedPlan &&
          validateSubscriptionPlan({
            ...storedPlan,
            id: input.planId,
            expectedVersion: storedPlan.version,
          });

        if (
          !requestedPlanSnapshot?.exists ||
          !validated ||
          !validated.valid ||
          !validated.value.active
        ) {
          throw new OperationError("PLAN_UNAVAILABLE");
        }

        chosenPlan = toPlanSnapshot(validated.value);
        chosenPlanVersion = validated.value.expectedVersion;
      } else if (
        input.action === "activate" ||
        input.action === "renew"
      ) {
        if (
          typeof current.planId !== "string" ||
          !/^plan-[1-3]$/.test(current.planId)
        ) {
          throw new OperationError("PLAN_UNAVAILABLE");
        }

        const currentPlanRef = db
          .collection("super_admin_subscription_plans")
          .doc(current.planId);

        const currentPlanDocument = await transaction.get(currentPlanRef);
        const storedPlan = currentPlanDocument.data();

        const validated =
          storedPlan &&
          validateSubscriptionPlan({
            ...storedPlan,
            id: current.planId,
            expectedVersion: storedPlan.version,
          });

        if (
          !currentPlanDocument.exists ||
          !validated ||
          !validated.valid
        ) {
          throw new OperationError("PLAN_UNAVAILABLE");
        }

        chosenPlan = toPlanSnapshot(validated.value);
        chosenPlanVersion = validated.value.expectedVersion;
      }

      if (input.action === "activate" && current?.status !== "pending") {
        throw new OperationError("INVALID_TRANSITION");
      }

      if (
        input.action === "renew" &&
        !["pending", "active", "suspended"].includes(current?.status ?? "")
      ) {
        throw new OperationError("INVALID_TRANSITION");
      }

      if (
        input.action === "changePlan" &&
        !["active", "suspended"].includes(current?.status ?? "")
      ) {
        throw new OperationError("INVALID_TRANSITION");
      }

      if (
        input.action === "extendExpiry" &&
        !["active", "suspended"].includes(current?.status ?? "")
      ) {
        throw new OperationError("INVALID_TRANSITION");
      }

      const oldPlanId = current?.planId ?? null;
      const oldExpiry = parseDate(current.expiresAt ?? null);
      const newData: Record<string, unknown> = { ...current };

      let nextStatus = current.status;
      let nextPlan = chosenPlan ?? current.planSnapshot;
      const nextPlanSnapshotVersion =
        chosenPlanVersion ?? current.planSnapshotVersion ?? null;

      let startAt = parseDate(current.startAt ?? null);
      let expiry = oldExpiry;
      let renewalAt = parseDate(current?.renewalAt ?? null);

      switch (input.action) {
        case "activate":
          if (
            !isRecord(nextPlan) ||
            typeof nextPlan.durationDays !== "number" ||
            nextPlan.durationDays < 1
          ) {
            throw new OperationError("INVALID_STORED_PLAN");
          }

          nextStatus = "active";
          startAt = actionTime;
          expiry = expiryFrom(actionTime, nextPlan.durationDays);
          renewalAt = expiry;
          break;

        case "renew": {
          if (
            !isRecord(nextPlan) ||
            typeof nextPlan.durationDays !== "number" ||
            nextPlan.durationDays < 1
          ) {
            throw new OperationError("INVALID_STORED_PLAN");
          }

          const duration = nextPlan.durationDays;
          const base =
            oldExpiry && oldExpiry > actionTime
              ? oldExpiry
              : actionTime;

          nextStatus = "active";
          startAt ??= actionTime;
          expiry = expiryFrom(base, duration);
          renewalAt = expiry;
          break;
        }

        case "changePlan":
          if (!chosenPlan) {
            throw new OperationError("PLAN_UNAVAILABLE");
          }

          nextPlan = chosenPlan;
          nextStatus = "active";
          startAt ??= actionTime;

          if (!expiry || expiry <= actionTime) {
            expiry = expiryFrom(actionTime, chosenPlan.durationDays);
          }

          renewalAt = expiry;
          break;

        case "extendExpiry":
          // An expired subscription continues from today; a current one
          // continues from its existing expiry date.
          expiry = expiryFrom(
            oldExpiry && oldExpiry > actionTime ? oldExpiry : actionTime,
            input.days!,
          );
          nextStatus = "active";
          renewalAt = expiry;
          break;
      }

      const nextVersion = (current?.version ?? 0) + 1;

      Object.assign(newData, {
        ownerUid,
        shopId,
        planId: nextPlan?.id ?? current?.planId,
        planSnapshot: nextPlan,
        planSnapshotVersion: nextPlanSnapshotVersion,
        status: nextStatus,
        startAt: startAt ? Timestamp.fromDate(startAt) : null,
        expiresAt: expiry ? Timestamp.fromDate(expiry) : null,
        renewalAt: renewalAt ? Timestamp.fromDate(renewalAt) : null,
        createdAt: current?.createdAt ?? timestamp,
        updatedAt: timestamp,
        updatedByUid: input.admin.uid,
        version: nextVersion,
        lastHistoryId: historyRef.id,
      });

      const profilePatch: Record<string, unknown> = {};

      if (
        accountAccessChange?.nextDisabled === false &&
        (owner.accessHoldReason !== accountAccessChange.holdReason ||
          owner.accountStatus !== "inactive")
      ) {
        throw new OperationError("OWNER_STATUS_CHANGED");
      }

      if (accountAccessChange?.nextDisabled === false) {
        profilePatch.accountStatus = "active";
        profilePatch.accountStatusUpdatedAt = timestamp;
        profilePatch.accountStatusUpdatedByUid = input.admin.uid;
        profilePatch.accessHoldReason = FieldValue.delete();
      }

      transaction.update(subscriptionRef, newData);

      if (Object.keys(profilePatch).length) {
        transaction.update(ownerRef, profilePatch);
      }

      transaction.create(historyRef, {
        ownerUid,
        shopId,
        previousPlanId: oldPlanId,
        newPlanId: String(newData.planId),
        previousPlanSnapshot: current.planSnapshot ?? null,
        newPlanSnapshot: nextPlan ?? null,
        previousPlanSnapshotVersion: current.planSnapshotVersion ?? null,
        newPlanSnapshotVersion: nextPlanSnapshotVersion,
        previousExpiryDate: oldExpiry
          ? Timestamp.fromDate(oldExpiry)
          : null,
        newExpiryDate: expiry ? Timestamp.fromDate(expiry) : null,
        previousStatus: current?.status ?? null,
        newStatus: nextStatus,
        action:
          input.action === "changePlan"
            ? "plan_changed"
            : input.action,
        paymentReference,
        adminUid: input.admin.uid,
        adminEmail: input.admin.email,
        timestamp,
      });

      if (paymentReference) {
        let nextSeq = 1;
        if (counterSnapshot && counterSnapshot.exists) {
          const cur = Number(counterSnapshot.data()?.currentSequence);
          if (Number.isFinite(cur) && cur > 0) nextSeq = Math.floor(cur) + 1;
        } else {
          const snap = await db.collection(PAYMENT_COLLECTION).select("paymentReference").get();
          let max = 0;
          for (const d of snap.docs) {
            const ref = d.data().paymentReference;
            if (typeof ref === "string" && /^\d+$/.test(ref.trim())) {
              const v = parseInt(ref.trim(), 10);
              if (Number.isFinite(v) && v > max) max = v;
            }
          }
          nextSeq = max + 1;
        }

        const allocatedReceipt = formatReceiptSequence(nextSeq);
        transaction.set(
          counterRef,
          { currentSequence: nextSeq, updatedAt: timestamp },
          { merge: true }
        );

        const paymentDocRef = db.collection(PAYMENT_COLLECTION).doc();
        transaction.set(paymentDocRef, {
          paymentReference: allocatedReceipt,
          ownerUid,
          ownerName: String(owner.ownerName || ""),
          businessName: String(owner.businessName || ""),
          shopId,
          email: String(owner.email || ""),
          planId: newData.planId,
          planName: nextPlan?.name ?? current?.planSnapshot?.name ?? "—",
          amount: Number(nextPlan?.priceAmount ?? current?.planSnapshot?.priceAmount ?? 0),
          currency: String(nextPlan?.currencyCode ?? current?.planSnapshot?.currencyCode ?? "INR"),
          paymentMethod: "other",
          paymentDate: timestamp,
          transactionReference: paymentReference,
          notes: `Subscription ${input.action} recorded with payment reference ${paymentReference}`,
          receivedByUid: input.admin.uid,
          receivedByEmail: input.admin.email,
          status: "completed",
          createdAt: timestamp,
          updatedAt: timestamp,
        });
      }

      return {
        ownerUid,
        shopId,
        planId: newData.planId,
        planName: nextPlan?.name ?? current?.planSnapshot?.name,
        planSnapshotVersion: nextPlanSnapshotVersion,
        status: effectiveSubscriptionStatus(
          nextStatus,
          newData.expiresAt,
          actionTime
        ),
        startAt: expiryIso(newData.startAt),
        expiresAt: expiryIso(newData.expiresAt),
        renewalAt: expiryIso(newData.renewalAt),
        version: nextVersion,
      };
    });

    return result;
  } catch (error) {
    if (accountAccessChange?.changed) {
      try {
        const [history, saved] = await Promise.all([
          historyRef.get(),
          subscriptionRef.get(),
        ]);

        if (
          history.exists &&
          saved.get("lastHistoryId") === historyRef.id
        ) {
          return apiError(
            "The change committed. Reload subscriptions before retrying.",
            409
          );
        }
      } catch (verificationError) {
        console.error(
          "[Subscriptions API] Could not verify an uncertain transaction result.",
          errorCode(verificationError)
        );

        return apiError(
          "The operation result is uncertain; reload the owner and subscription before retrying.",
          503
        );
      }

      try {
        await auth.updateUser(accountAccessChange.uid, {
          disabled: accountAccessChange.previousDisabled,
        });
      } catch (rollbackError) {
        console.error(
          "[Subscriptions API] Subscription transaction failed and Auth rollback failed.",
          errorCode(rollbackError)
        );

        return apiError(
          "Subscription was not committed and owner Auth access needs administrator reconciliation.",
          500
        );
      }
    }

    if (error instanceof OperationError) {
      const responses: Record<
        string,
        { message: string; status: number }
      > = {
        OWNER_NOT_FOUND: {
          message: "Owner was not found.",
          status: 404,
        },
        OWNER_MISMATCH: {
          message: "Owner UID does not match the stored profile.",
          status: 409,
        },
        OWNER_REMOVAL_IN_PROGRESS: {
          message:
            "Subscription changes are blocked while this owner is being permanently removed.",
          status: 409,
        },
        SUBSCRIPTION_OWNER_MISMATCH: {
          message: "Subscription owner mapping is inconsistent.",
          status: 409,
        },
        VERSION_CONFLICT: {
          message:
            "The subscription changed in another session. Reload and retry.",
          status: 409,
        },
        SUBSCRIPTION_NOT_FOUND: {
          message: "Subscription was not found.",
          status: 404,
        },
        PLAN_UNAVAILABLE: {
          message: "The selected plan is unavailable.",
          status: 409,
        },
        INVALID_TRANSITION: {
          message:
            "This subscription action is not valid for its current status.",
          status: 409,
        },
        EXPIRY_NOT_EXTENDABLE: {
          message:
            "This subscription cannot have its expiry extended.",
          status: 409,
        },
        SUBSCRIPTION_EXPIRED: {
          message:
            "This subscription has expired; renew it instead of reactivating it.",
          status: 409,
        },
        OWNER_STATUS_CHANGED: {
          message:
            "The owner's account status changed during this operation. Reload and retry.",
          status: 409,
        },
        INVALID_STORED_STATUS: {
          message: "The stored subscription status is invalid.",
          status: 409,
        },
        INVALID_STORED_PLAN: {
          message: "The stored subscription plan is invalid.",
          status: 409,
        },
      };

      const mapped = responses[error.message] ?? {
        message: "Subscription operation is invalid.",
        status: 400,
      };

      return apiError(mapped.message, mapped.status);
    }

    const code = errorCode(error);

    if (code === "auth/insufficient-permission") {
      return apiError(
        "Firebase Auth user-update permission is not granted to the server identity.",
        403
      );
    }

    console.error(
      "[Subscriptions API] Subscription operation failed.",
      code || error
    );

    return apiError(
      "Subscription operation could not be completed.",
      500
    );
  }
}

type SubscriptionAction =
  | "activate"
  | "renew"
  | "changePlan"
  | "extendExpiry";

interface SubscriptionData extends DocumentData {
  ownerUid: string;
  planId: string;
  planSnapshot: SubscriptionPlanSnapshot;
  planSnapshotVersion?: number;
  status: StoredSubscriptionStatus;
  startAt: Timestamp | null;
  expiresAt: Timestamp | null;
  renewalAt: Timestamp | null;
  createdAt: Timestamp;
  version: number;
}

interface SubscriptionCandidate {
  doc: QueryDocumentSnapshot<DocumentData>;
  ownerUid: string;
  shopId: string;
  planId: string;
  status: string;
  expiresAt: string | null;
}

class OperationError extends Error {}

async function loadOwnerProfiles(
  subscriptions: SubscriptionCandidate[],
  db: FirebaseFirestore.Firestore,
): Promise<Map<string, ReturnType<typeof toOwnerProfile>>> {
  const uids = [
    ...new Set(
      subscriptions.map((subscription) => subscription.ownerUid)
    ),
  ];

  const owners = new Map<string, ReturnType<typeof toOwnerProfile>>();

  for (let offset = 0; offset < uids.length; offset += 500) {
    const refs = uids
      .slice(offset, offset + 500)
      .map((uid) => db.collection(OWNER_COLLECTION).doc(uid));

    const snapshots = await db.getAll(...refs);

    for (const snapshot of snapshots) {
      const data = snapshot.data();

      if (data) {
        owners.set(
          snapshot.id,
          toOwnerProfile(snapshot.id, data, null)
        );
      }
    }
  }

  return owners;
}

async function readAll(
  collection: FirebaseFirestore.CollectionReference,
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const results: QueryDocumentSnapshot<DocumentData>[] = [];

  let query = collection
    .orderBy(FieldPath.documentId())
    .limit(PAGE_LIMIT);

  while (true) {
    const page = await query.get();
    results.push(...page.docs);

    if (results.length > MAX_RECORDS) {
      throw new Error(
        "Subscription collection exceeds the supported record limit."
      );
    }

    if (page.size < PAGE_LIMIT) {
      return results;
    }

    query = collection
      .orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_LIMIT);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function iso(value: unknown): string | null {
  const parsed = parseDate(value);
  return parsed?.toISOString() ?? null;
}

function expiryIso(value: unknown): string | null {
  return iso(value);
}

function errorCode(error: unknown): string | null {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  )
    ? error.code
    : null;
}

function toPlanSnapshot(
  plan: SubscriptionPlanInput
): SubscriptionPlanSnapshot {
  return {
    id: plan.id,
    name: plan.name,
    priceAmount: plan.priceAmount,
    currencyCode: plan.currencyCode,
    durationDays: plan.durationDays,
    features: [...plan.features],
    limits: {
      employees: plan.limits.employees,
      products: plan.limits.products,
      monthlyInvoices: plan.limits.monthlyInvoices,
      storage: plan.limits.storage
        ? { ...plan.limits.storage }
        : null,
    },
  };
}

function apiError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

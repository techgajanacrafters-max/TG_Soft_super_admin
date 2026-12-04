import { createHash } from "node:crypto";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { validateSubscriptionPlan } from "@/lib/subscription-plans/schema";

const SUBSCRIPTION_COLLECTION = "subscriptions";
const OWNER_COLLECTION = "business_owners";
const HISTORY_COLLECTION = "subscription_history";
const PLAN_COLLECTION = "super_admin_subscription_plans";
const PAGE_SIZE = 100;
const TRANSACTION_CONCURRENCY = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function historyId(ownerUid: string, planId: string, version: number): string {
  return createHash("sha256")
    .update(`${ownerUid}\0${planId}\0${version}`)
    .digest("hex");
}

function toPlanSnapshot(
  planId: string,
  version: number,
  value: unknown,
): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  const validation = validateSubscriptionPlan({
    ...value,
    id: planId,
    expectedVersion: version,
  });
  if (!validation.valid) return null;
  return {
    id: planId,
    name: validation.value.name,
    priceAmount: validation.value.priceAmount,
    currencyCode: validation.value.currencyCode,
    durationDays: validation.value.durationDays,
    features: validation.value.features,
    limits: validation.value.limits,
  };
}

function ownerShopId(owner: FirebaseFirestore.DocumentData, uid: string): unknown {
  if (typeof owner.shopId === "string") return owner.shopId;
  if (typeof owner.businessId === "string") return owner.businessId;
  if (typeof owner.ownerId === "string") return owner.ownerId;
  return uid;
}

export async function syncPlanSubscriptions(
  db: FirebaseFirestore.Firestore,
  planId: string,
  planVersion: number,
  revisionId: string,
): Promise<void> {
  const planRef = db.collection(PLAN_COLLECTION).doc(planId);
  const revisionRef = planRef.collection("revisions").doc(revisionId);
  const revisionSnapshot = await revisionRef.get();
  if (!revisionSnapshot.exists) {
    throw new Error(`Plan revision ${planId}/${revisionId} is missing.`);
  }
  const revision = revisionSnapshot.data()!;
  if (revision.version !== planVersion) {
    throw new Error(`Plan revision ${planId}/${revisionId} has a mismatched version.`);
  }

  const newPlanSnapshot = toPlanSnapshot(
    planId,
    planVersion,
    revision.planSnapshot,
  );
  const adminUid = revision.recordedByUid;
  let processedSubscriptions = 0;
  let reviewCount = 0;
  const reviewOwnerUids: string[] = [];

  const writeState = async (
    status: "running" | "complete" | "needs_review",
    completed = false,
  ) => {
    const state = {
      version: planVersion,
      status,
      processedSubscriptions,
      reviewCount,
      reviewOwnerUids,
      updatedAt: FieldValue.serverTimestamp(),
      ...(completed ? { completedAt: FieldValue.serverTimestamp() } : {}),
    };
    await revisionRef.set({ subscriptionSync: state }, { merge: true });
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(planRef);
      if (
        current.exists &&
        current.get("version") === planVersion &&
        current.get("latestRevisionId") === revisionId
      ) {
        transaction.update(planRef, { subscriptionSync: state });
      }
    });
  };

  if (!newPlanSnapshot || typeof adminUid !== "string" || !adminUid) {
    reviewCount = 1;
    await writeState("needs_review", true);
    return;
  }

  await writeState("running");
  let query = db.collection(SUBSCRIPTION_COLLECTION)
    .where("planId", "==", planId)
    .orderBy(FieldPath.documentId())
    .limit(PAGE_SIZE);

  while (true) {
    const page = await query.get();
    for (let offset = 0; offset < page.docs.length; offset += TRANSACTION_CONCURRENCY) {
      const batch = page.docs.slice(offset, offset + TRANSACTION_CONCURRENCY);
      const results = await Promise.all(batch.map(async (subscriptionDoc) => {
        const ownerUid = subscriptionDoc.id;
        const subscriptionRef = subscriptionDoc.ref;
        const ownerRef = db.collection(OWNER_COLLECTION).doc(ownerUid);

        return db.runTransaction(async (transaction) => {
          const [currentSubscription, ownerSnapshot] = await Promise.all([
            transaction.get(subscriptionRef),
            transaction.get(ownerRef),
          ]);
          if (!currentSubscription.exists) return "skipped" as const;
          const subscription = currentSubscription.data()!;
          if (subscription.planId !== planId) return "skipped" as const;
          if (!ownerSnapshot.exists || !ownerSnapshot.data()) {
            return { ownerUid, outcome: "review" as const };
          }

          const owner = ownerSnapshot.data()!;
          const shopId = ownerShopId(owner, ownerUid);
          if (
            (owner.uid !== undefined && owner.uid !== ownerUid) ||
            subscription.ownerUid !== ownerUid ||
            typeof shopId !== "string" ||
            !shopId.trim() ||
            subscription.shopId !== shopId
          ) {
            return { ownerUid, outcome: "review" as const };
          }

          const storedVersion = subscription.planSnapshotVersion ?? 0;
          if (!Number.isSafeInteger(storedVersion) || storedVersion < 0) {
            return { ownerUid, outcome: "review" as const };
          }
          const oldPlanSnapshot = isRecord(subscription.planSnapshot)
            ? subscription.planSnapshot
            : null;
          if (storedVersion > planVersion) return "current" as const;
          if (storedVersion === planVersion) {
            return isEqual(oldPlanSnapshot, newPlanSnapshot)
              ? "current" as const
              : { ownerUid, outcome: "review" as const };
          }

          const snapshotChanged = !isEqual(oldPlanSnapshot, newPlanSnapshot);
          const nextHistoryId = historyId(ownerUid, planId, planVersion);
          const nextHistoryRef = db.collection(HISTORY_COLLECTION).doc(nextHistoryId);
          if (snapshotChanged && (await transaction.get(nextHistoryRef)).exists) {
            return { ownerUid, outcome: "review" as const };
          }

          const currentVersion = subscription.version ?? 0;
          if (!Number.isSafeInteger(currentVersion) || currentVersion < 0) {
            return { ownerUid, outcome: "review" as const };
          }
          transaction.update(subscriptionRef, {
            planSnapshot: newPlanSnapshot,
            planSnapshotVersion: planVersion,
            updatedAt: FieldValue.serverTimestamp(),
            updatedByUid: adminUid,
            version: currentVersion + 1,
            ...(snapshotChanged ? { lastHistoryId: nextHistoryId } : {}),
          });
          if (snapshotChanged) {
            transaction.create(nextHistoryRef, {
              ownerUid,
              shopId,
              previousPlanId: subscription.planId,
              newPlanId: planId,
              previousPlanSnapshot: oldPlanSnapshot,
              newPlanSnapshot,
              previousPlanSnapshotVersion: storedVersion,
              newPlanSnapshotVersion: planVersion,
              previousExpiryDate: subscription.expiresAt ?? null,
              newExpiryDate: subscription.expiresAt ?? null,
              previousStatus: subscription.status ?? null,
              newStatus: subscription.status ?? null,
              action: "plan_configuration_updated",
              paymentReference: null,
              adminUid,
              adminEmail: null,
              timestamp: new Date(),
            });
          }
          return "updated" as const;
        });
      }));

      processedSubscriptions += results.length;
      for (const result of results) {
        if (typeof result === "object") {
          reviewCount += 1;
          if (reviewOwnerUids.length < 100) reviewOwnerUids.push(result.ownerUid);
        }
      }
    }

    await writeState("running");
    if (page.size < PAGE_SIZE) break;
    query = db.collection(SUBSCRIPTION_COLLECTION)
      .where("planId", "==", planId)
      .orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_SIZE);
  }

  const status = reviewCount > 0 ? "needs_review" : "complete";
  await writeState(status, true);
}

function isEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length &&
      left.every((value, index) => isEqual(value, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length &&
    leftKeys.every((key) => isEqual(left[key], right[key]));
}

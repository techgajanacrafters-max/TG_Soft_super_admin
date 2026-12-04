import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import {
  OWNER_COLLECTION,
  OWNER_REMOVAL_JOB_COLLECTION,
  toOwnerProfile,
  type OwnerProfile,
} from "./schema";
import { parseDate, SUBSCRIPTION_COLLECTION } from "@/lib/subscriptions/schema";

export type OwnerAccessAction = "activate" | "deactivate";

export class OwnerAccessConflictError extends Error {}
export class OwnerAccessOwnerNotFoundError extends Error {}
export class OwnerAuthAccountMissingError extends Error {}
export class OwnerAccessReconciliationError extends Error {}

export async function updateOwnerAccess(
  db: Firestore,
  auth: Auth,
  uid: string,
  adminUid: string,
  action: OwnerAccessAction,
): Promise<OwnerProfile> {
  const ownerRef = db.collection(OWNER_COLLECTION).doc(uid);
  const subscriptionRef = db.collection(SUBSCRIPTION_COLLECTION).doc(uid);
  const removalJobRef = db.collection(OWNER_REMOVAL_JOB_COLLECTION).doc(uid);
  const [ownerSnapshot, removalJob] = await Promise.all([
    ownerRef.get(),
    removalJobRef.get(),
  ]);
  if (!ownerSnapshot.exists || !ownerSnapshot.data()) throw new OwnerAccessOwnerNotFoundError();
  if (removalJob.exists) throw new OwnerAccessConflictError("Owner removal is in progress.");

  const ownerData = ownerSnapshot.data()!;
  const ownerProfile = toOwnerProfile(uid, ownerData, null);
  const ownerUid = typeof ownerData.uid === "string" ? ownerData.uid : ownerSnapshot.id;
  const shopId = ownerProfile.shopId;
  if (ownerUid !== uid) {
    throw new OwnerAccessConflictError("Owner UID does not match the stored profile.");
  }

  let user;
  try {
    user = await auth.getUser(uid);
  } catch (error) {
    if (errorCode(error) === "auth/user-not-found") {
      throw new OwnerAuthAccountMissingError("The owner's Firebase Authentication account no longer exists.");
    }
    throw error;
  }

  const nextDisabled = action === "deactivate";
  if (action === "activate") {
    const subscription = await subscriptionRef.get();
    const data = subscription.data();
    if (!subscription.exists || data?.ownerUid !== uid || data.shopId !== shopId ||
        data.status !== "active" ||
        (parseDate(data.expiresAt)?.getTime() ?? 0) <= Date.now()) {
      throw new OwnerAccessConflictError(
        "An owner can be activated only with a matching, current active subscription.",
      );
    }
  }

  let authChangeAttempted = false;
  try {
    if (user.disabled !== nextDisabled) {
      authChangeAttempted = true;
      await auth.updateUser(uid, { disabled: nextDisabled });
    }
    await db.runTransaction(async (transaction) => {
      const [removal, owner, subscription] = await Promise.all([
        transaction.get(removalJobRef),
        transaction.get(ownerRef),
        transaction.get(subscriptionRef),
      ]);
      if (removal.exists) throw new OwnerAccessConflictError("Owner removal is in progress.");
      if (!owner.exists || !owner.data()) throw new OwnerAccessOwnerNotFoundError();
      const currentData = owner.data()!;
      const currentUid = typeof currentData.uid === "string" ? currentData.uid : owner.id;
      const currentShopId = typeof currentData.shopId === "string" && currentData.shopId
        ? currentData.shopId
        : typeof currentData.businessId === "string" && currentData.businessId
          ? currentData.businessId
          : typeof currentData.ownerId === "string" && currentData.ownerId
            ? currentData.ownerId
            : currentUid;
      if (currentUid !== uid || currentShopId !== shopId) {
        throw new OwnerAccessConflictError("Owner identity or Shop ID changed during the status update.");
      }
      if (action === "activate") {
        const data = subscription.data();
        if (!subscription.exists || data?.ownerUid !== uid || data.shopId !== shopId ||
            data.status !== "active" ||
            (parseDate(data.expiresAt)?.getTime() ?? 0) <= Date.now()) {
          throw new OwnerAccessConflictError(
            "The active subscription changed during owner activation. Reload and retry.",
          );
        }
      }

      transaction.update(ownerRef, {
        accountStatus: action === "activate" ? "active" : "inactive",
        accountStatusUpdatedAt: FieldValue.serverTimestamp(),
        accountStatusUpdatedByUid: adminUid,
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: adminUid,
        accessHoldReason: action === "activate"
          ? FieldValue.delete()
          : "admin_deactivated",
      });
    });
  } catch (error) {
    if (authChangeAttempted) {
      try {
        const currentUser = await auth.getUser(uid);
        if (currentUser.disabled !== user.disabled) {
          await auth.updateUser(uid, { disabled: user.disabled });
        }
      } catch (rollbackError) {
        console.error("[Owner status API] Firestore update and Firebase Auth rollback failed.", errorCode(rollbackError));
        throw new OwnerAccessReconciliationError(
          "Owner status could not be saved and the Auth state needs administrator reconciliation.",
        );
      }
    }
    throw error;
  }

  const [updatedOwner, updatedUser] = await Promise.all([
    ownerRef.get(),
    auth.getUser(uid).catch((error: unknown) => {
      if (errorCode(error) === "auth/user-not-found") {
        throw new OwnerAuthAccountMissingError("The owner's Firebase Authentication account no longer exists.");
      }
      throw error;
    }),
  ]);
  if (!updatedOwner.exists || !updatedOwner.data()) throw new OwnerAccessOwnerNotFoundError();
  return toOwnerProfile(uid, updatedOwner.data()!, updatedUser.disabled);
}

function errorCode(error: unknown): string | null {
  return typeof error === "object" && error !== null && "code" in error &&
    typeof error.code === "string" ? error.code : null;
}

import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase/admin";
import { getOwner, OwnerNotFoundError } from "@/lib/owners/data";
import {
  OWNER_COLLECTION,
  OWNER_REMOVAL_JOB_COLLECTION,
  validateOwnerInput,
} from "@/lib/owners/schema";
import {
  findOwnerDocumentReferences,
  OwnerReferenceDeletionError,
  recursivelyDeleteOwnerReferences,
} from "@/lib/owners/removal";
import {
  deleteOwnerAuthentication,
  disableOwnerAuthentication,
} from "@/lib/owners/removal-auth";
import { OwnerRemovalConflictError } from "@/lib/owners/removal-schema";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext<"/api/admin/owners/[uid]">) {
  const { response } = await requireSuperAdmin();
  if (response) return response;
  const resolvedParams = await context.params;
  const uid = resolvedParams?.uid ? decodeURIComponent(resolvedParams.uid).trim() : "";
  if (!uid) return apiError("Owner UID is required.", 400);

  try {
    const { owner } = await getOwner(uid);
    return NextResponse.json({ owner }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OwnerNotFoundError) return apiError("Owner was not found.", 404);
    console.error("[Owner API] Could not load owner profile.", error);
    return apiError("Owner profile could not be loaded.", 500);
  }
}

export async function PATCH(request: Request, context: RouteContext<"/api/admin/owners/[uid]">) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;
  const { uid } = await context.params;
  if (Number(request.headers.get("content-length") ?? "0") > 20_000) {
    return apiError("Owner details payload is too large.", 413);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Request body must be valid JSON.", 400);
  }

  const validation = validateOwnerInput(body);
  if (!validation.valid) {
    return NextResponse.json(
      { error: "Owner details are invalid.", details: validation.errors },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auth = getAdminAuth();
  const db = getAdminFirestore();
  if (!auth || !db) return apiError("Firebase Admin SDK is not configured.", 503);

  try {
    await getOwner(uid);
    const user = await auth.getUser(uid);
    const previousEmail = user.email;
    const next = validation.value;
    const emailChanged = next.email !== previousEmail?.toLowerCase();
    if (emailChanged && !previousEmail) return apiError("The Auth account has no email address to update.", 409);
    if (emailChanged) await auth.updateUser(uid, { email: next.email });
    try {
      await db.collection("business_owners").doc(uid).update({
        ownerName: next.ownerName,
        businessName: next.businessName,
        email: next.email,
        mobileNumber: next.mobileNumber,
        address: next.address,
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: admin.uid,
      });
    } catch (error) {
      if (emailChanged) {
        try {
          await auth.updateUser(uid, { email: previousEmail });
        } catch (rollbackError) {
          console.error("[Owner API] Profile update failed and Auth email rollback also failed.", errorCode(rollbackError));
          return apiError("Profile update failed and the Auth email needs administrator reconciliation.", 500);
        }
      }
      throw error;
    }

    return NextResponse.json({ owner: (await getOwner(uid)).owner }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof OwnerNotFoundError) return apiError("Owner was not found.", 404);
    const code = errorCode(error);
    if (code === "auth/insufficient-permission") {
      return apiError("Firebase Auth user-update permission is not granted to the server identity.", 403);
    }
    if (code === "auth/email-already-exists") return apiError("That email address is already in use.", 409);
    console.error("[Owner API] Could not update owner profile.", code);
    return apiError("Owner profile could not be updated.", 500);
  }
}

export async function DELETE(request: Request, context: RouteContext<"/api/admin/owners/[uid]">) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;
  const { uid } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    return apiError("Owner UID is invalid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Permanent removal confirmation is required.", 400);
  }
  if (!isRecord(body) || body.confirmed !== true ||
      body.confirmation !== `REMOVE ${uid}`) {
    return apiError(`Type REMOVE ${uid} to confirm permanent owner removal.`, 400);
  }

  const auth = getAdminAuth();
  const db = getAdminFirestore();
  if (!auth || !db) return apiError("Firebase Admin SDK is not configured.", 503);

  const ownerRef = db.collection(OWNER_COLLECTION).doc(uid);
  const jobRef = db.collection(OWNER_REMOVAL_JOB_COLLECTION).doc(uid);
  let removalStarted = false;
  let authAccessBlocked = false;

  try {
    const [ownerSnapshot, existingJob] = await Promise.all([
      ownerRef.get(),
      jobRef.get(),
    ]);
    if (!ownerSnapshot.exists && !existingJob.exists) {
      return apiError("Owner was not found.", 404);
    }

    const ownerData = ownerSnapshot.data();
    const jobData = existingJob.data();
    const shopId = ownerSnapshot.exists
      ? ownerData && typeof ownerData.shopId === "string" && ownerData.shopId
        ? ownerData.shopId
        : ownerData && typeof ownerData.businessId === "string" && ownerData.businessId
          ? ownerData.businessId
          : ownerData && typeof ownerData.ownerId === "string" && ownerData.ownerId
            ? ownerData.ownerId
            : uid
      : typeof jobData?.shopId === "string"
        ? jobData.shopId
        : null;
    if (!shopId) {
      return apiError("The incomplete removal record has no Shop ID; administrator reconciliation is required.", 409);
    }
    if (ownerSnapshot.exists &&
        (typeof ownerData?.uid === "string" && ownerData.uid !== uid ||
          typeof ownerData?.shopId === "string" && ownerData.shopId !== shopId)) {
      return apiError("Owner identity or Shop ID validation failed. No data was removed.", 409);
    }
    if (existingJob.exists &&
        (jobData?.ownerUid !== uid || jobData.shopId !== shopId)) {
      return apiError("The existing removal record does not match this owner.", 409);
    }

    await findOwnerDocumentReferences(db, uid, shopId);
    const now = new Date();
    const leaseUntil = Timestamp.fromDate(new Date(now.getTime() + 15 * 60_000));
    await db.runTransaction(async (transaction) => {
      const [currentJob, currentOwner] = await Promise.all([
        transaction.get(jobRef),
        transaction.get(ownerRef),
      ]);
      const currentJobData = currentJob.data();
      if (currentJob.exists &&
          (currentJobData?.ownerUid !== uid || currentJobData.shopId !== shopId)) {
        throw new OwnerRemovalConflictError("The existing removal record does not match this owner.");
      }
      if (currentJob.exists && currentJobData?.status === "in_progress") {
        const currentLease = currentJobData.leaseUntil instanceof Timestamp
          ? currentJobData.leaseUntil.toDate()
          : null;
        if (currentLease && currentLease.getTime() > now.getTime()) {
          throw new OwnerRemovalConflictError("An owner removal is already in progress.");
        }
      }
      if (currentOwner.exists) {
        const currentData = currentOwner.data();
        const currentShopId = typeof currentData?.shopId === "string" && currentData.shopId
          ? currentData.shopId
          : typeof currentData?.businessId === "string" && currentData.businessId
            ? currentData.businessId
            : typeof currentData?.ownerId === "string" && currentData.ownerId
              ? currentData.ownerId
              : uid;
        if ((typeof currentData?.uid === "string" && currentData.uid !== uid) ||
            currentShopId !== shopId) {
          throw new OwnerRemovalConflictError("Owner identity changed during removal validation.");
        }
      } else if (!currentJob.exists) {
        throw new OwnerNotFoundError();
      }

      const job = {
        ownerUid: uid,
        shopId,
        requestedByUid: admin.uid,
        status: "in_progress",
        phase: "blocking_access",
        startedAt: currentJobData?.startedAt ?? Timestamp.fromDate(now),
        updatedAt: Timestamp.fromDate(now),
        leaseUntil,
      };
      if (currentJob.exists) {
        transaction.update(jobRef, { ...job, failureReason: FieldValue.delete() });
      }
      else transaction.create(jobRef, job);
      if (currentOwner.exists) {
        transaction.update(ownerRef, {
          accountStatus: "inactive",
          accessHoldReason: "owner_removal_in_progress",
          removalStartedAt: Timestamp.fromDate(now),
          removalStartedByUid: admin.uid,
          updatedAt: FieldValue.serverTimestamp(),
          updatedByUid: admin.uid,
        });
      }
    });
    removalStarted = true;

    const authUser = await auth.getUser(uid).catch((error: unknown) => {
      if (errorCode(error) === "auth/user-not-found") return null;
      throw error;
    });
    authAccessBlocked = !authUser || authUser.disabled;
    await disableOwnerAuthentication(auth, uid);
    if (authUser && !authUser.disabled) authAccessBlocked = true;

    await jobRef.update({
      phase: "removing_business_data",
      updatedAt: FieldValue.serverTimestamp(),
      leaseUntil: Timestamp.fromDate(new Date(Date.now() + 15 * 60_000)),
    });
    for (let pass = 0; pass < 3; pass += 1) {
      const references = await findOwnerDocumentReferences(db, uid, shopId);
      await recursivelyDeleteOwnerReferences(db, references, uid);
      const leftovers = await findOwnerDocumentReferences(db, uid, shopId);
      if (leftovers.every((reference) => reference.path === ownerRef.path)) break;
      if (pass === 2) {
        throw new Error("Owner-linked records continued to appear during removal.");
      }
    }

    const remainingReferences = await findOwnerDocumentReferences(db, uid, shopId);
    if (remainingReferences.some((reference) => reference.path !== ownerRef.path)) {
      throw new Error("Owner-linked Firestore records remain after cleanup.");
    }

    await jobRef.update({
      phase: "removing_auth_account",
      updatedAt: FieldValue.serverTimestamp(),
      leaseUntil: Timestamp.fromDate(new Date(Date.now() + 15 * 60_000)),
    });
    await deleteOwnerAuthentication(auth, uid);
    authAccessBlocked = true;
    await jobRef.update({
      phase: "removing_owner_profile",
      updatedAt: FieldValue.serverTimestamp(),
      leaseUntil: Timestamp.fromDate(new Date(Date.now() + 15 * 60_000)),
    });
    await db.recursiveDelete(ownerRef);
    if ((await ownerRef.get()).exists) {
      throw new Error("The owner profile still exists after deletion.");
    }
    if ((await findOwnerDocumentReferences(db, uid, shopId)).length > 0) {
      throw new Error("Owner-linked Firestore records remain after final verification.");
    }

    await jobRef.delete();
    if ((await jobRef.get()).exists) {
      throw new Error("The owner-removal operation record could not be cleared.");
    }
    return NextResponse.json({
      ownerUid: uid,
      deleted: true,
      permanentDeletion: true,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OwnerNotFoundError) return apiError("Owner was not found.", 404);
    const code = errorCode(error);
    if (removalStarted) {
      try {
        await jobRef.update({
          status: "failed",
          phase: "reconciliation_required",
          failureReason: error instanceof OwnerReferenceDeletionError
            ? `firestore_delete_${String(error.firestoreCode ?? "unknown")}`
            : code ?? "unknown_error",
          updatedAt: FieldValue.serverTimestamp(),
          leaseUntil: Timestamp.fromDate(new Date()),
        });
      } catch (jobError) {
        console.error("[Owner API] Removal failed and its recovery record could not be updated.", errorCode(jobError));
      }
    }
    if (error instanceof OwnerRemovalConflictError) return apiError(error.message, 409);
    if (error instanceof OwnerReferenceDeletionError) {
      console.error("[Owner API] Firestore rejected owner data deletion.", {
        documentPath: error.documentPath,
        firestoreCode: error.firestoreCode,
      });
      if (
        error.firestoreCode === 7 ||
        error.firestoreCode === "permission-denied" ||
        (typeof error.firestoreCode === "string" && error.firestoreCode.includes("permission-denied"))
      ) {
        return apiError(
          `Permanent removal is incomplete because Firestore denied deleting ${error.documentPath}. The owner's access remains blocked. Grant the server identity the required Firestore document-delete permission, then retry removal.`,
          403,
        );
      }
    }
    if (code === "auth/insufficient-permission") {
      return apiError(
        authAccessBlocked
          ? "Permanent removal is incomplete because Firebase Auth deletion permission is not granted. The account remains disabled; retry removal or reconcile the recorded operation."
          : "Permanent removal is incomplete because Firebase Auth permissions are insufficient. The owner profile is on hold, but Firebase Auth may still permit sign-in; administrator reconciliation is required.",
        403,
      );
    }
    console.error("[Owner API] Permanent owner removal did not complete.", code ?? error);
    return apiError(
      removalStarted
        ? authAccessBlocked
          ? "Permanent removal is incomplete. The Firebase Authentication account remains disabled; retry removal or reconcile the recorded operation."
          : "Permanent removal is incomplete. The owner profile is on hold, but Firebase Authentication may still permit sign-in; administrator reconciliation is required."
        : "Permanent owner removal could not be started. No owner data was removed.",
      500,
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorCode(error: unknown): string | null {
  return typeof error === "object" && error !== null && "code" in error &&
    typeof error.code === "string" ? error.code : null;
}

function apiError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

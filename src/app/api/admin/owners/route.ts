import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase/admin";
import { listOwners } from "@/lib/owners/data";
import { OWNER_COLLECTION, validateOwnerInput, validateOwnerPassword } from "@/lib/owners/schema";
import {
  SUBSCRIPTION_COLLECTION,
  SUBSCRIPTION_HISTORY_COLLECTION,
  type SubscriptionPlanSnapshot,
} from "@/lib/subscriptions/schema";
import {
  SUBSCRIPTION_PLAN_COLLECTION,
  validateSubscriptionPlan,
  type SubscriptionPlanInput,
  type SubscriptionPlanId,
} from "@/lib/subscription-plans/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { response } = await requireSuperAdmin();
  if (response) return response;

  const params = new URL(request.url).searchParams;
  const page = Number(params.get("page") ?? "1");
  const pageSize = Number(params.get("pageSize") ?? "20");
  const query = params.get("q") ?? "";
  const status = params.get("status") ?? "all";
  const planId = params.get("planId") ?? "";
  if (!Number.isSafeInteger(page) || page < 1 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100 ||
      query.length > 120 || !["all", "active", "inactive", "unknown"].includes(status)) {
    return NextResponse.json(
      { error: "Owner filters are invalid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await listOwners({ query, status, planId, page, pageSize });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Owners API] Could not load owner records.", error);
    return NextResponse.json(
      { error: "Owner records could not be loaded." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: Request) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 20_000) {
    return NextResponse.json(
      { error: "Owner creation payload is too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Owner details and a subscription plan are required." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const ownerValidation = validateOwnerInput(body);
  if (!ownerValidation.valid) {
    return NextResponse.json(
      { error: "Owner details are invalid.", details: ownerValidation.errors },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const passwordValidation = validateOwnerPassword(body);
  if (!passwordValidation.valid) {
    return NextResponse.json(
      { error: "Owner password is invalid.", details: passwordValidation.errors },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (typeof body.planId !== "string" || !/^plan-[1-3]$/.test(body.planId)) {
    return NextResponse.json(
      { error: "Select a valid subscription plan." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auth = getAdminAuth();
  const db = getAdminFirestore();
  if (!auth || !db) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const planId = body.planId as SubscriptionPlanId;
  const planRef = db.collection(SUBSCRIPTION_PLAN_COLLECTION).doc(planId);
  let planSnapshot: SubscriptionPlanSnapshot;
  let planSnapshotVersion: number;
  try {
    const planDocument = await planRef.get();
    const stored = planDocument.data();
    const validation = stored && validateSubscriptionPlan({
      ...stored,
      id: planId,
      expectedVersion: stored.version,
    });
    if (!planDocument.exists || !validation || !validation.valid || !validation.value.active) {
      return NextResponse.json(
        { error: "The selected plan is unavailable. Reload the plan list and try again." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    planSnapshot = snapshotPlan(validation.value);
    planSnapshotVersion = validation.value.expectedVersion;
  } catch (error) {
    console.error("[Owners API] Could not validate the selected plan.", error);
    return NextResponse.json(
      { error: "The selected subscription plan could not be validated." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  let createdUser: Awaited<ReturnType<typeof auth.createUser>>;
  try {
    createdUser = await auth.createUser({
      email: ownerValidation.value.email,
      displayName: ownerValidation.value.ownerName,
      password: passwordValidation.password,
      emailVerified: false,
      disabled: true,
    });
  } catch (error) {
    const code = errorCode(error);
    if (code === "auth/email-already-exists") {
      return NextResponse.json(
        { error: "An account already exists for this email address." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[Owners API] Firebase Authentication account creation failed.", code);
    return NextResponse.json(
      { error: firebaseAuthMessage(code, "The owner account could not be created.") },
      { status: code === "auth/insufficient-permission" ? 403 : 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = new Date();
  const nowTimestamp = Timestamp.fromDate(now);
  const ownerRef = db.collection(OWNER_COLLECTION).doc(createdUser.uid);
  const subscriptionRef = db.collection(SUBSCRIPTION_COLLECTION).doc(createdUser.uid);
  const usageCounters = db.collection("shops").doc(createdUser.uid)
    .collection("usage_counters");
  const historyRef = db.collection(SUBSCRIPTION_HISTORY_COLLECTION).doc();
  const ownerData = {
    uid: createdUser.uid,
    shopId: createdUser.uid,
    ownerName: ownerValidation.value.ownerName,
    businessName: ownerValidation.value.businessName,
    mobileNumber: ownerValidation.value.mobileNumber,
    email: ownerValidation.value.email,
    address: ownerValidation.value.address,
    logoUrl: null,
    createdAt: now.toISOString(),
    createdByUid: admin.uid,
    accountStatus: "inactive",
    accountStatusUpdatedAt: nowTimestamp,
    accessHoldReason: "subscription_pending",
  };
  const subscriptionData = {
    ownerUid: createdUser.uid,
    shopId: createdUser.uid,
    planId,
    planSnapshot,
    planSnapshotVersion,
    status: "pending",
    startAt: null,
    expiresAt: null,
    renewalAt: null,
    createdAt: nowTimestamp,
    updatedAt: nowTimestamp,
    updatedByUid: admin.uid,
    version: 1,
  };
  try {
    await db.runTransaction(async (transaction) => {
      const currentPlan = await transaction.get(planRef);
      if (!currentPlan.exists || currentPlan.get("version") !== planSnapshotVersion) {
        throw new OwnerPlanVersionConflict();
      }
      transaction.create(ownerRef, ownerData);
      transaction.create(subscriptionRef, subscriptionData);
      transaction.create(usageCounters.doc("employees"), {
        shopId: createdUser.uid,
        schemaVersion: 1,
        employeeCount: 0,
        updatedAt: nowTimestamp,
      });
      transaction.create(usageCounters.doc("products"), {
        shopId: createdUser.uid,
        schemaVersion: 1,
        productCount: 0,
        updatedAt: nowTimestamp,
      });
      transaction.create(usageCounters.doc("invoices"), {
        shopId: createdUser.uid,
        schemaVersion: 1,
        invoiceYear: now.getUTCFullYear(),
        invoiceMonth: now.getUTCMonth() + 1,
        monthlyInvoiceCount: 0,
        invoiceNumberSequence: 0,
        updatedAt: nowTimestamp,
      });
      transaction.create(historyRef, {
        ownerUid: createdUser.uid,
        shopId: createdUser.uid,
        previousPlanId: null,
        newPlanId: planId,
        previousPlanSnapshot: null,
        newPlanSnapshot: planSnapshot,
        previousPlanSnapshotVersion: null,
        newPlanSnapshotVersion: planSnapshotVersion,
        previousExpiryDate: null,
        newExpiryDate: null,
        previousStatus: null,
        newStatus: "pending",
        action: "assigned",
        paymentReference: null,
        adminUid: admin.uid,
        adminEmail: admin.email,
        timestamp: nowTimestamp,
      });
    });
  } catch (error) {
    try {
      await auth.deleteUser(createdUser.uid);
    } catch (cleanupError) {
      console.error(
        "[Owners API] Firestore provisioning failed and the new disabled Auth account could not be rolled back.",
        errorCode(cleanupError),
      );
      return NextResponse.json(
        { error: "Owner provisioning failed and the disabled account needs administrator reconciliation." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof OwnerPlanVersionConflict) {
      return NextResponse.json(
        { error: "The selected plan changed during owner creation. Reload plans and try again." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[Owners API] Atomic owner provisioning failed; the new Auth account was removed.", error);
    return NextResponse.json(
      { error: "Owner profile and subscription could not be created. No owner account was retained." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const [savedOwner, savedSubscription, savedAuthUser] = await Promise.all([
      ownerRef.get(),
      subscriptionRef.get(),
      auth.getUser(createdUser.uid),
    ]);
    if (savedOwner.get("uid") !== createdUser.uid ||
        savedOwner.get("shopId") !== createdUser.uid ||
        savedSubscription.get("ownerUid") !== createdUser.uid ||
        savedSubscription.get("planId") !== planId ||
        savedSubscription.get("planSnapshotVersion") !== planSnapshotVersion ||
        savedSubscription.get("status") !== "pending" ||
        savedAuthUser.uid !== createdUser.uid ||
        savedAuthUser.email !== ownerValidation.value.email ||
        !savedAuthUser.disabled) {
      throw new Error("Owner and subscription verification did not match the created account.");
    }
  } catch (error) {
    console.error("[Owners API] Owner records were committed but post-write verification failed.", error);
    return NextResponse.json(
      { error: "Owner records were created but could not be verified. Reload the owner list before retrying." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json({
    owner: {
      uid: createdUser.uid,
      shopId: createdUser.uid,
      ownerName: ownerData.ownerName,
      businessName: ownerData.businessName,
      email: ownerData.email,
      mobileNumber: ownerData.mobileNumber,
      address: ownerData.address,
      accountStatus: ownerData.accountStatus,
      createdAt: ownerData.createdAt,
    },
    subscription: {
      ownerUid: createdUser.uid,
      shopId: createdUser.uid,
      planId,
      planSnapshot,
      planSnapshotVersion,
      status: "pending",
      version: 1,
    },
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

class OwnerPlanVersionConflict extends Error {}

function snapshotPlan(plan: SubscriptionPlanInput): SubscriptionPlanSnapshot {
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
      storage: plan.limits.storage ? { ...plan.limits.storage } : null,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorCode(error: unknown): string | null {
  return typeof error === "object" && error !== null && "code" in error &&
    typeof error.code === "string" ? error.code : null;
}

function firebaseAuthMessage(code: string | null, fallback: string): string {
  if (code === "auth/insufficient-permission") {
    return "Firebase Auth user-creation permission is not granted to the server identity.";
  }
  if (code === "auth/invalid-email") return "Enter a valid owner email address.";
  return fallback;
}

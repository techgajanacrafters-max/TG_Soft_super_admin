import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { verifySuperAdminSession } from "@/lib/auth/session";
import { getAdminFirestore } from "@/lib/firebase/admin";
import {
  emptySubscriptionPlan,
  SUBSCRIPTION_PLAN_COLLECTION,
  SUBSCRIPTION_PLAN_IDS,
  validateSubscriptionPlan,
  type SubscriptionPlanId,
  type SubscriptionPlanSlot,
  type SubscriptionPlanSyncState,
} from "@/lib/subscription-plans/schema";
import { syncPlanSubscriptions } from "@/lib/subscriptions/plan-sync";

export const dynamic = "force-dynamic";

async function getAuthorizedAdminUid(): Promise<string | NextResponse> {
  const session = await verifySuperAdminSession();
  if (!session.isValid || !session.admin) {
    const status = session.code === "CONFIG_ERROR" ? 503 : 401;
    return NextResponse.json(
      { error: "Super Admin authorization is required." },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
  return session.admin.uid;
}

function toISOString(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return null;
}

function storedSyncState(value: unknown): SubscriptionPlanSyncState | null {
  if (!isRecord(value) ||
      !Number.isSafeInteger(value.version) ||
      !["pending", "running", "complete", "needs_review"].includes(String(value.status)) ||
      !Number.isSafeInteger(value.processedSubscriptions) ||
      !Number.isSafeInteger(value.reviewCount) ||
      !Array.isArray(value.reviewOwnerUids) ||
      value.reviewOwnerUids.some((uid) => typeof uid !== "string")) {
    return null;
  }
  return {
    version: value.version as number,
    status: value.status as SubscriptionPlanSyncState["status"],
    processedSubscriptions: value.processedSubscriptions as number,
    reviewCount: value.reviewCount as number,
    reviewOwnerUids: value.reviewOwnerUids,
    updatedAt: toISOString(value.updatedAt),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function storedPlan(
  id: SubscriptionPlanId,
  data: FirebaseFirestore.DocumentData | undefined,
): SubscriptionPlanSlot {
  if (!data) return emptySubscriptionPlan(id);
  const validation = validateSubscriptionPlan({ ...data, id, expectedVersion: data.version });
  if (!validation.valid) {
    throw new Error(`Stored plan ${id} is invalid: ${validation.errors.join(" ")}`);
  }
  return {
    id,
    configured: true,
    name: validation.value.name,
    description: validation.value.description,
    priceAmount: validation.value.priceAmount,
    currencyCode: validation.value.currencyCode,
    durationDays: validation.value.durationDays,
    active: validation.value.active,
    features: validation.value.features,
    limits: validation.value.limits,
    updatedAt: toISOString(data.updatedAt),
    version: data.version,
    subscriptionSync: storedSyncState(data.subscriptionSync),
  };
}

export async function GET() {
  const adminUid = await getAuthorizedAdminUid();
  if (adminUid instanceof NextResponse) return adminUid;

  const db = getAdminFirestore();
  if (!db) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const snapshot = await db.collection(SUBSCRIPTION_PLAN_COLLECTION).get();
    const allowedIds = new Set<string>(SUBSCRIPTION_PLAN_IDS);
    if (snapshot.docs.some((document) => !allowedIds.has(document.id))) {
      return NextResponse.json(
        { error: "Unexpected records exist in the plan configuration collection." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
    const records = new Map(snapshot.docs.map((document) => [document.id, document.data()]));
    const plans = SUBSCRIPTION_PLAN_IDS.map((id) => storedPlan(id, records.get(id)));
    return NextResponse.json({ plans }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Subscription plans API] Could not read plan configuration.", error);
    return NextResponse.json(
      { error: "Plan configuration could not be loaded." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function PUT(request: Request) {
  const adminUid = await getAuthorizedAdminUid();
  if (adminUid instanceof NextResponse) return adminUid;

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 20_000) {
    return NextResponse.json(
      { error: "Plan configuration payload is too large." },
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

  const validation = validateSubscriptionPlan(body);
  if (!validation.valid) {
    return NextResponse.json(
      { error: "Plan configuration is invalid.", details: validation.errors },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = getAdminFirestore();
  if (!db) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const plan = validation.value;
  const planRef = db.collection(SUBSCRIPTION_PLAN_COLLECTION).doc(plan.id);
  const revisionRef = planRef.collection("revisions").doc();
  let newVersion = plan.expectedVersion + 1;
  let planCommitted = false;

  try {
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(planRef);
      const currentVersion = current.exists ? current.get("version") : 0;
      if (currentVersion !== plan.expectedVersion) {
        throw new PlanVersionConflict();
      }
      newVersion = currentVersion + 1;

      const snapshot = {
        name: plan.name,
        description: plan.description,
        priceAmount: plan.priceAmount,
        currencyCode: plan.currencyCode,
        durationDays: plan.durationDays,
        active: plan.active,
        features: plan.features,
        limits: plan.limits,
      };
      const timestamp = FieldValue.serverTimestamp();
      const subscriptionSync = {
        version: newVersion,
        status: "pending",
        processedSubscriptions: 0,
        reviewCount: 0,
        reviewOwnerUids: [],
        updatedAt: timestamp,
      };
      transaction.set(planRef, {
        ...snapshot,
        createdAt: current.exists && current.get("createdAt") !== undefined
          ? current.get("createdAt")
          : timestamp,
        updatedAt: timestamp,
        updatedByUid: adminUid,
        version: newVersion,
        latestRevisionId: revisionRef.id,
        subscriptionSync,
      });
      transaction.create(revisionRef, {
        planSnapshot: snapshot,
        recordedAt: timestamp,
        recordedByUid: adminUid,
        version: newVersion,
        subscriptionSync: {
          version: newVersion,
          status: "pending",
          processedSubscriptions: 0,
          reviewCount: 0,
          reviewOwnerUids: [],
        },
      });
    });
    planCommitted = true;

    await syncPlanSubscriptions(db, plan.id, newVersion, revisionRef.id);

    const saved = await planRef.get();
    const result = storedPlan(plan.id, saved.data());
    return NextResponse.json({ plan: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof PlanVersionConflict) {
      return NextResponse.json(
        { error: "This plan changed in another session. Reload the plan and try again." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[Subscription plans API] Could not save plan configuration.", error);
    if (planCommitted) {
      return NextResponse.json(
        {
          error: "The plan was saved, but subscription synchronization did not finish. Reload the plan and retry.",
          version: newVersion,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: "Plan configuration could not be saved." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function DELETE(request: Request) {
  const adminUid = await getAuthorizedAdminUid();
  if (adminUid instanceof NextResponse) return adminUid;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Plan removal details are invalid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!isRecord(body) || !SUBSCRIPTION_PLAN_IDS.includes(body.id as SubscriptionPlanId) ||
      !Number.isSafeInteger(body.expectedVersion) || (body.expectedVersion as number) < 1) {
    return NextResponse.json(
      { error: "Plan removal details are invalid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = getAdminFirestore();
  if (!db) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const planId = body.id as SubscriptionPlanId;
  const planRef = db.collection(SUBSCRIPTION_PLAN_COLLECTION).doc(planId);
  try {
    await db.runTransaction(async (transaction) => {
      const plan = await transaction.get(planRef);
      if (!plan.exists) throw new PlanNotFound();
      if (plan.get("version") !== body.expectedVersion) throw new PlanVersionConflict();

      const assigned = await transaction.get(
        db.collection("subscriptions").where("planId", "==", planId).limit(1),
      );
      if (!assigned.empty) throw new PlanStillAssigned();
      transaction.delete(planRef);
    });

    return NextResponse.json(
      { deleted: true, id: planId },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof PlanNotFound) {
      return NextResponse.json(
        { error: "The subscription plan was not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof PlanVersionConflict) {
      return NextResponse.json(
        { error: "This plan changed in another session. Reload and try again." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof PlanStillAssigned) {
      return NextResponse.json(
        { error: "This plan is assigned to an owner and cannot be removed." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[Subscription plans API] Could not remove plan configuration.", error);
    return NextResponse.json(
      { error: "Subscription plan could not be removed." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

class PlanVersionConflict extends Error {}
class PlanNotFound extends Error {}
class PlanStillAssigned extends Error {}

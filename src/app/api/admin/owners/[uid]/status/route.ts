import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase/admin";
import {
  OwnerAccessConflictError,
  OwnerAccessOwnerNotFoundError,
  OwnerAccessReconciliationError,
  OwnerAuthAccountMissingError,
  updateOwnerAccess,
} from "@/lib/owners/access";

export const dynamic = "force-dynamic";

type OwnerAction = "activate" | "deactivate";

export async function POST(request: Request, context: RouteContext<"/api/admin/owners/[uid]/status">) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;
  const { uid } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Request body must be valid JSON.", 400);
  }
  if (!isRecord(body) || !["activate", "deactivate"].includes(String(body.action))) {
    return apiError("Owner status action is invalid.", 400);
  }

  const action = body.action as OwnerAction;
  const auth = getAdminAuth();
  const db = getAdminFirestore();
  if (!auth || !db) return apiError("Firebase Admin SDK is not configured.", 503);

  try {
    const owner = await updateOwnerAccess(db, auth, uid, admin.uid, action);
    return NextResponse.json({ owner }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof OwnerAccessOwnerNotFoundError) return apiError("Owner was not found.", 404);
    if (error instanceof OwnerAccessConflictError) {
      return apiError(error.message, 409);
    }
    if (error instanceof OwnerAuthAccountMissingError) {
      return apiError(error.message, 409);
    }
    if (error instanceof OwnerAccessReconciliationError) {
      return apiError(error.message, 500);
    }
    const code = errorCode(error);
    if (code === "auth/user-not-found") return apiError("The owner's Firebase Authentication account no longer exists.", 409);
    if (code === "auth/insufficient-permission") {
      return apiError("Firebase Auth user-update permission is not granted to the server identity.", 403);
    }
    console.error("[Owner status API] Could not update owner access.", code);
    return apiError("Owner status could not be updated.", 500);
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

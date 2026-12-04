import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { PAYMENT_COLLECTION, validatePaymentUpdateInput } from "@/lib/payments/schema";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/admin/payments/[id]">
) {
  const { response } = await requireSuperAdmin();
  if (response) return response;

  const { id } = await context.params;
  if (!id || id.includes("/")) return apiError("Payment ID is invalid.", 400);

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    const doc = await db.collection(PAYMENT_COLLECTION).doc(id).get();
    if (!doc.exists || !doc.data() || doc.data()!.isDeleted === true) {
      return apiError("Payment record not found.", 404);
    }

    const data = doc.data()!;
    return NextResponse.json({
      payment: {
        id: doc.id,
        paymentReference: data.paymentReference || doc.id,
        ownerUid: data.ownerUid,
        ownerName: data.ownerName || "—",
        businessName: data.businessName || "—",
        shopId: data.shopId || "—",
        email: data.email || "—",
        planId: data.planId || null,
        planName: data.planName || null,
        amount: Number(data.amount || 0),
        currency: data.currency || "INR",
        paymentMethod: data.paymentMethod,
        paymentDate: iso(data.paymentDate),
        transactionReference: data.transactionReference || "—",
        notes: data.notes || "",
        receivedByUid: data.receivedByUid || "—",
        receivedByEmail: data.receivedByEmail || null,
        status: data.status || "completed",
        createdAt: iso(data.createdAt),
        updatedAt: iso(data.updatedAt),
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Payment Details API] Could not load payment.", error);
    return apiError("Payment record could not be loaded.", 500);
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/admin/payments/[id]">
) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  const { id } = await context.params;
  if (!id || id.includes("/")) return apiError("Payment ID is invalid.", 400);

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    const docRef = db.collection(PAYMENT_COLLECTION).doc(id);
    const doc = await docRef.get();
    if (!doc.exists || !doc.data() || doc.data()!.isDeleted === true) {
      return apiError("Payment record not found.", 404);
    }

    const currentData = doc.data()!;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError("Invalid JSON body.", 400);
    }

    const validation = validatePaymentUpdateInput(body);
    if (!validation.valid || !validation.value) {
      return NextResponse.json({
        error: "Validation failed.",
        errors: validation.errors,
      }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }

    const { value } = validation;
    const updates: Record<string, unknown> = {
      updatedAt: FieldValue.serverTimestamp(),
      lastEditedByUid: admin.uid,
      lastEditedByEmail: admin.email || null,
    };

    if (value.amount !== undefined) updates.amount = value.amount;
    if (value.paymentMethod !== undefined) updates.paymentMethod = value.paymentMethod;
    if (value.transactionReference !== undefined) updates.transactionReference = value.transactionReference;
    if (value.notes !== undefined) updates.notes = value.notes;
    if (value.paymentDate !== undefined) updates.paymentDate = Timestamp.fromDate(value.paymentDate);
    if (value.status !== undefined) updates.status = value.status;

    await docRef.update(updates);

    const updatedDoc = await docRef.get();
    const data = updatedDoc.data() || currentData;

    return NextResponse.json({
      success: true,
      payment: {
        id: doc.id,
        paymentReference: data.paymentReference || doc.id,
        ownerUid: data.ownerUid,
        ownerName: data.ownerName || "—",
        businessName: data.businessName || "—",
        shopId: data.shopId || "—",
        email: data.email || "—",
        planId: data.planId || null,
        planName: data.planName || null,
        amount: Number(data.amount || 0),
        currency: data.currency || "INR",
        paymentMethod: data.paymentMethod,
        paymentDate: iso(data.paymentDate),
        transactionReference: data.transactionReference || "—",
        notes: data.notes || "",
        receivedByUid: data.receivedByUid || "—",
        receivedByEmail: data.receivedByEmail || null,
        status: data.status || "completed",
        createdAt: iso(data.createdAt),
        updatedAt: iso(data.updatedAt),
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Payment Edit API] Could not update payment.", error);
    return apiError("Payment record could not be updated.", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: RouteContext<"/api/admin/payments/[id]">
) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  const { id } = await context.params;
  if (!id || id.includes("/")) return apiError("Payment ID is invalid.", 400);

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    const docRef = db.collection(PAYMENT_COLLECTION).doc(id);
    const doc = await docRef.get();
    if (!doc.exists || !doc.data() || doc.data()!.isDeleted === true) {
      return apiError("Payment record not found.", 404);
    }

    const data = doc.data()!;

    await docRef.update({
      isDeleted: true,
      status: "cancelled",
      deletedAt: FieldValue.serverTimestamp(),
      deletedByUid: admin.uid,
      deletedByEmail: admin.email || null,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      removedPayment: {
        id: doc.id,
        paymentReference: data.paymentReference || doc.id,
        ownerUid: data.ownerUid,
        amount: data.amount,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Payment Deletion API] Could not remove payment.", error);
    return apiError("Payment record could not be removed.", 500);
  }
}

function iso(value: unknown): string | null {
  if (value && typeof value === "object" && "toDate" in value &&
      typeof value.toDate === "function") return value.toDate().toISOString();
  if (typeof value === "string") return value;
  return null;
}

function apiError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

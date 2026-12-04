import { NextResponse } from "next/server";
import { requireSuperAdmin, apiError } from "@/lib/admin/api";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { INVOICE_COLLECTION, calculateInvoiceTotals } from "@/lib/invoices/schema";

export const dynamic = "force-dynamic";

function iso(timestamp: unknown): string {
  if (!timestamp) return new Date().toISOString();
  if (typeof timestamp === "string") return timestamp;
  if (timestamp instanceof Date) return timestamp.toISOString();
  if (typeof (timestamp as any).toDate === "function") {
    return (timestamp as any).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { response } = await requireSuperAdmin();
  if (response) return response;

  const resolvedParams = await params;
  const invoiceId = resolvedParams.id?.trim();
  if (!invoiceId) return apiError("Invoice ID is required.", 400);

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    const doc = await db.collection(INVOICE_COLLECTION).doc(invoiceId).get();
    if (!doc.exists) {
      return apiError("Invoice not found.", 404);
    }

    const d = doc.data() || {};
    const items = Array.isArray(d.items) ? d.items : [];
    const totals = calculateInvoiceTotals(items, d.discount || 0, d.gst || 0);

    const isSuperAdmin = d.createdBy === "super_admin" || d.creatorRole === "super_admin";
    const createdBy = isSuperAdmin ? "super_admin" : "owner";

    const invoice = {
      id: doc.id,
      invoiceNumber: d.invoiceNumber || doc.id,
      shopId: d.shopId || "—",
      ownerUid: d.ownerUid || d.userId || d.ownerId || "",
      ownerName: d.ownerName || "—",
      businessName: d.businessName || "—",
      customerName: d.customerName || "Walk-in Customer",
      customerPhone: d.customerPhone || "—",
      customerEmail: d.customerEmail || null,
      customerAddress: d.customerAddress || null,
      date: iso(d.date || d.createdAt),
      deliveryDate: d.deliveryDate ? iso(d.deliveryDate) : null,
      dueDate: d.dueDate ? iso(d.dueDate) : null,
      items: items.map((it: any) => ({
        productId: it.productId,
        productName: it.productName || it.name || "Item",
        quantity: Number(it.quantity) || 1,
        sellingPrice: Number(it.sellingPrice ?? it.price) || 0,
        discount: Number(it.discount) || 0,
        total: Number(it.total) || ((Number(it.quantity) || 1) * (Number(it.sellingPrice ?? it.price) || 0) - (Number(it.discount) || 0)),
      })),
      discount: Number(d.discount) || 0,
      gst: Number(d.gst) || 0,
      subtotal: Number.isFinite(Number(d.subtotal)) ? Number(d.subtotal) : totals.subtotal,
      totalDiscount: Number.isFinite(Number(d.totalDiscount)) ? Number(d.totalDiscount) : totals.totalDiscount,
      totalGst: Number.isFinite(Number(d.totalGst)) ? Number(d.totalGst) : totals.totalGst,
      grandTotal: Number.isFinite(Number(d.grandTotal)) ? Number(d.grandTotal) : totals.grandTotal,
      paymentMethod: d.paymentMethod || "Cash",
      paymentStatus: d.paymentStatus || "completed",
      invoiceType: d.invoiceType || "Sale",
      billType: d.billType || "b2c",
      gstNumber: d.gstNumber || null,
      panNumber: d.panNumber || null,
      notes: d.notes || null,
      createdBy,
      creatorRole: createdBy,
      creatorUid: d.creatorUid || null,
      creatorEmail: d.creatorEmail || null,
      createdAt: iso(d.createdAt || d.date),
      updatedAt: iso(d.updatedAt || d.createdAt || d.date),
    };

    return NextResponse.json({ invoice });
  } catch (error) {
    console.error("[Invoice Detail API] error:", error);
    return apiError(error instanceof Error ? error.message : "Failed to load invoice details.", 500);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  const resolvedParams = await params;
  const invoiceId = resolvedParams.id?.trim();
  if (!invoiceId) return apiError("Invoice ID is required.", 400);

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    const invoiceRef = db.collection(INVOICE_COLLECTION).doc(invoiceId);
    const doc = await invoiceRef.get();
    if (!doc.exists) {
      return apiError("Invoice not found.", 404);
    }

    const data = doc.data() || {};
    if (data.isDeleted === true) {
      return apiError("Invoice has already been removed.", 404);
    }

    // STRICT SECURITY RULE: Only Admin-created invoices can be removed.
    // Owner-created invoices must remain protected and cannot be deleted.
    const isSuperAdmin = data.createdBy === "super_admin" || data.creatorRole === "super_admin";
    if (!isSuperAdmin) {
      return NextResponse.json(
        {
          error: "Forbidden: Owner-created invoices cannot be removed. Only Admin-created invoices are eligible for removal.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Completely remove the invoice record from Firestore
    await invoiceRef.delete();

    return NextResponse.json(
      {
        success: true,
        removedInvoiceId: doc.id,
        invoiceNumber: data.invoiceNumber || doc.id,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[Invoice Removal API] error:", error);
    return apiError(error instanceof Error ? error.message : "Failed to remove invoice.", 500);
  }
}

import { NextResponse } from "next/server";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { OWNER_COLLECTION } from "@/lib/owners/schema";
import { SUBSCRIPTION_COLLECTION } from "@/lib/subscriptions/schema";
import {
  PAYMENT_COLLECTION,
  validatePaymentInput,
  formatReceiptSequence,
  type PaymentRecord,
} from "@/lib/payments/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { response } = await requireSuperAdmin();
  if (response) return response;

  const url = new URL(request.url);
  const searchParams = url.searchParams;
  const ownerUid = searchParams.get("ownerUid")?.trim() || "";
  const paymentMethod = searchParams.get("paymentMethod")?.trim() || "all";
  const status = searchParams.get("status")?.trim() || "all";
  const query = searchParams.get("q")?.trim().toLowerCase() || "";
  const fromDate = searchParams.get("fromDate")?.trim() || "";
  const toDate = searchParams.get("toDate")?.trim() || "";
  const format = searchParams.get("format")?.trim() || "json";

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    let baseQuery: FirebaseFirestore.Query = db.collection(PAYMENT_COLLECTION);

    if (ownerUid) {
      baseQuery = baseQuery.where("ownerUid", "==", ownerUid);
    }
    if (paymentMethod && paymentMethod !== "all") {
      baseQuery = baseQuery.where("paymentMethod", "==", paymentMethod);
    }
    if (status && status !== "all") {
      baseQuery = baseQuery.where("status", "==", status);
    }

    const snapshot = await baseQuery.limit(500).get();

    let payments = snapshot.docs
      .filter((doc) => doc.data().isDeleted !== true)
      .map((doc) => {
      const data = doc.data();
      return {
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
      };
    });

    if (fromDate) {
      const fromTime = new Date(fromDate).getTime();
      if (!Number.isNaN(fromTime)) {
        payments = payments.filter((p) => p.paymentDate && new Date(p.paymentDate).getTime() >= fromTime);
      }
    }

    if (toDate) {
      const toTime = new Date(toDate).getTime() + 86_400_000 - 1; // End of day
      if (!Number.isNaN(toTime)) {
        payments = payments.filter((p) => p.paymentDate && new Date(p.paymentDate).getTime() <= toTime);
      }
    }

    if (query) {
      payments = payments.filter((p) =>
        p.ownerName.toLowerCase().includes(query) ||
        p.businessName.toLowerCase().includes(query) ||
        p.paymentReference.toLowerCase().includes(query) ||
        p.transactionReference.toLowerCase().includes(query) ||
        p.shopId.toLowerCase().includes(query) ||
        p.email.toLowerCase().includes(query)
      );
    }

    payments.sort((a, b) =>
      String(b.paymentDate ?? "").localeCompare(String(a.paymentDate ?? ""))
    );

    // Compute totals & metrics
    const totalCollected = payments
      .filter((p) => p.status === "completed")
      .reduce((sum, p) => sum + p.amount, 0);

    const methodTotals: Record<string, number> = {};
    for (const p of payments) {
      if (p.status === "completed") {
        methodTotals[p.paymentMethod] = (methodTotals[p.paymentMethod] || 0) + p.amount;
      }
    }

    const statusTotals: Record<string, number> = {};
    for (const p of payments) {
      statusTotals[p.status] = (statusTotals[p.status] || 0) + 1;
    }

    if (format === "csv") {
      const headers = [
        "Payment Reference",
        "Owner Name",
        "Business Name",
        "Shop ID",
        "Amount",
        "Currency",
        "Payment Method",
        "Payment Date",
        "Transaction ID",
        "Status",
        "Received By",
        "Notes",
      ];
      const rows = payments.map((p) => [
        `"${p.paymentReference}"`,
        `"${p.ownerName.replace(/"/g, '""')}"`,
        `"${p.businessName.replace(/"/g, '""')}"`,
        `"${p.shopId}"`,
        p.amount,
        `"${p.currency}"`,
        `"${p.paymentMethod}"`,
        `"${p.paymentDate || ""}"`,
        `"${p.transactionReference.replace(/"/g, '""')}"`,
        `"${p.status}"`,
        `"${p.receivedByEmail || p.receivedByUid}"`,
        `"${p.notes.replace(/"/g, '""')}"`,
      ]);
      const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="payments-report-${Date.now()}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      payments,
      total: payments.length,
      totalCollected,
      methodTotals,
      statusTotals,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Payments API] Could not load payments.", error);
    return apiError("Payment records could not be loaded.", 500);
  }
}

export async function POST(request: Request) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Request body must be valid JSON.", 400);
  }

  const validation = validatePaymentInput(body);
  if (!validation.valid || !validation.value) {
    return NextResponse.json(
      { error: "Payment details are invalid.", details: validation.errors },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  const { ownerUid, amount, currency, paymentMethod, paymentDate, transactionReference, notes, status } = validation.value;

  try {
    // Verify owner exists
    const ownerDoc = await db.collection(OWNER_COLLECTION).doc(ownerUid).get();
    if (!ownerDoc.exists || !ownerDoc.data()) {
      return apiError("Selected Business Owner does not exist.", 404);
    }

    const ownerData = ownerDoc.data()!;
    const ownerName = String(ownerData.ownerName || "");
    const businessName = String(ownerData.businessName || "");
    const email = String(ownerData.email || "");
    const shopId = String(ownerData.shopId || ownerData.businessId || ownerUid);

    // Retrieve active subscription details if any
    const subDoc = await db.collection(SUBSCRIPTION_COLLECTION).doc(ownerUid).get();
    const subData = subDoc.exists ? subDoc.data() : null;
    const planId = subData?.planId || null;
    const planName = subData?.planSnapshot?.name || null;

    // Check duplicate transaction reference within this owner to prevent double submissions
    const duplicateCheck = await db.collection(PAYMENT_COLLECTION)
      .where("transactionReference", "==", transactionReference)
      .where("ownerUid", "==", ownerUid)
      .limit(5)
      .get();

    const activeDuplicate = duplicateCheck.docs.find((d) => d.data().isDeleted !== true);
    if (activeDuplicate) {
      return apiError("A payment with this Transaction/Reference ID already exists for this Owner.", 409);
    }

    const now = new Date();
    const timestamp = Timestamp.fromDate(now);
    const paymentTimestamp = Timestamp.fromDate(paymentDate);

    const paymentDocRef = db.collection(PAYMENT_COLLECTION).doc();
    const counterRef = db.collection("platform_counters").doc("payment_receipts");

    let allocatedReceipt = "0001";

    await db.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let nextSeq = 1;
      if (counterDoc.exists) {
        const cur = Number(counterDoc.data()?.currentSequence);
        if (Number.isFinite(cur) && cur > 0) {
          nextSeq = Math.floor(cur) + 1;
        }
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

      allocatedReceipt = formatReceiptSequence(nextSeq);

      transaction.set(
        counterRef,
        {
          currentSequence: nextSeq,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      transaction.set(paymentDocRef, {
        paymentReference: allocatedReceipt,
        ownerUid,
        ownerName,
        businessName,
        shopId,
        email,
        planId,
        planName,
        amount,
        currency,
        paymentMethod,
        paymentDate: paymentTimestamp,
        transactionReference,
        notes,
        receivedByUid: admin.uid,
        receivedByEmail: admin.email,
        status,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    });

    const newPayment = {
      paymentReference: allocatedReceipt,
      ownerUid,
      ownerName,
      businessName,
      shopId,
      email,
      planId,
      planName,
      amount,
      currency,
      paymentMethod,
      paymentDate: paymentTimestamp,
      transactionReference,
      notes,
      receivedByUid: admin.uid,
      receivedByEmail: admin.email,
      status,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return NextResponse.json({
      payment: {
        id: paymentDocRef.id,
        ...newPayment,
        paymentDate: paymentDate.toISOString(),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Payments API] Could not record payment.", error);
    return apiError("Payment could not be recorded.", 500);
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

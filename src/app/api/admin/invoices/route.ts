import { NextResponse } from "next/server";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { requireSuperAdmin, apiError } from "@/lib/admin/api";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { OWNER_COLLECTION } from "@/lib/owners/schema";
import {
  INVOICE_COLLECTION,
  calculateInvoiceTotals,
  validateInvoiceCreateInput,
  type InvoiceRecord,
  type InvoiceSource,
  type BillType,
  type InvoicePaymentStatus,
} from "@/lib/invoices/schema";
import { readNextInvoiceSequence, commitInvoiceSequence } from "@/lib/invoices/sequence";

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

export async function GET(request: Request) {
  const { response } = await requireSuperAdmin();
  if (response) return response;

  const url = new URL(request.url);
  const searchParams = url.searchParams;
  const source = (searchParams.get("source")?.trim() || "all") as InvoiceSource;
  const ownerUid = searchParams.get("ownerUid")?.trim() || "";
  const query = searchParams.get("q")?.trim().toLowerCase() || "";
  const billType = searchParams.get("billType")?.trim() || "all";
  const paymentStatus = searchParams.get("paymentStatus")?.trim() || "all";
  const fromDate = searchParams.get("fromDate")?.trim() || "";
  const toDate = searchParams.get("toDate")?.trim() || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "20", 10)));

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    // 1. Fetch Owners mapping for Shop ID and names
    const ownersSnap = await db.collection(OWNER_COLLECTION).get();
    const ownersMap = new Map<string, {
      ownerName: string;
      businessName: string;
      shopId: string;
      email: string;
      mobileNumber: string;
      address: string;
    }>();
    const shopToOwnerMap = new Map<string, string>(); // shopId -> ownerUid

    ownersSnap.docs.forEach((doc) => {
      const data = doc.data();
      const shopId = String(data.shopId || data.businessId || doc.id);
      ownersMap.set(doc.id, {
        ownerName: String(data.ownerName || data.name || data.displayName || "—"),
        businessName: String(data.businessName || data.shopName || "—"),
        shopId,
        email: String(data.email || ""),
        mobileNumber: String(data.mobileNumber || data.phone || data.mobile || data.phoneNumber || ""),
        address: String(data.address || data.shopAddress || ""),
      });
      if (shopId) {
        shopToOwnerMap.set(shopId, doc.id);
      }
    });

    // 2. Fetch Invoices from root collection
    const snapshot = await db.collection(INVOICE_COLLECTION).limit(1000).get();

    let allInvoices: InvoiceRecord[] = snapshot.docs
      .filter((doc) => doc.data().isDeleted !== true)
      .map((doc) => {
      const d = doc.data();
      // Determine creator
      const isSuperAdmin = d.createdBy === "super_admin" || d.creatorRole === "super_admin";
      const createdBy = isSuperAdmin ? "super_admin" : "owner";

      // Associate owner info
      let oUid = d.ownerUid || d.userId || d.ownerId || "";
      if (!oUid && d.shopId && shopToOwnerMap.has(d.shopId)) {
        oUid = shopToOwnerMap.get(d.shopId)!;
      }
      const ownerMeta = ownersMap.get(oUid) || {
        ownerName: d.ownerName || "—",
        businessName: d.businessName || "—",
        shopId: d.shopId || "—",
      };

      const items = Array.isArray(d.items) ? d.items : [];
      const totals = calculateInvoiceTotals(items, d.discount || 0, d.gst || 0);

      const grandTotal = Number.isFinite(Number(d.grandTotal))
        ? Number(d.grandTotal)
        : totals.grandTotal;

      const subtotal = Number.isFinite(Number(d.subtotal))
        ? Number(d.subtotal)
        : totals.subtotal;

      const totalDiscount = Number.isFinite(Number(d.totalDiscount))
        ? Number(d.totalDiscount)
        : totals.totalDiscount;

      const totalGst = Number.isFinite(Number(d.totalGst))
        ? Number(d.totalGst)
        : totals.totalGst;

      return {
        id: doc.id,
        invoiceNumber: d.invoiceNumber || doc.id,
        shopId: d.shopId || ownerMeta.shopId,
        ownerUid: oUid,
        ownerName: d.ownerName || ownerMeta.ownerName,
        businessName: d.businessName || ownerMeta.businessName,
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
        subtotal,
        totalDiscount,
        totalGst,
        grandTotal,
        paymentMethod: d.paymentMethod || "Cash",
        paymentStatus: (d.paymentStatus || "completed") as InvoicePaymentStatus,
        invoiceType: d.invoiceType || "Sale",
        billType: (d.billType || "b2c") as BillType,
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
    });

    // 3. Global counts across all loaded records before filters
    let adminInvoicesCount = 0;
    let ownerInvoicesCount = 0;
    const ownerCountsMap = new Map<string, { count: number; totalAmount: number }>();

    for (const inv of allInvoices) {
      if (inv.createdBy === "super_admin") {
        adminInvoicesCount++;
      } else {
        ownerInvoicesCount++;
        // Track owner-created invoices only for owner cards
        if (inv.ownerUid) {
          const cur = ownerCountsMap.get(inv.ownerUid) || { count: 0, totalAmount: 0 };
          cur.count++;
          cur.totalAmount += inv.grandTotal;
          ownerCountsMap.set(inv.ownerUid, cur);
        }
      }
    }

    // 4. Apply Filters
    let filtered = allInvoices;

    // Filter by Source (All / Admin / Owner)
    // Non-negotiable separation:
    // All Invoices: ONLY owner-created invoices across all owners. NEVER Admin-created invoices!
    // Owner Invoices: ONLY owner-created invoices for selected owner. NEVER Admin-created invoices!
    // Admin Invoices: ONLY Super Admin-created invoices across all owners. NEVER owner-created invoices!
    if (source === "all" || source === "owner") {
      filtered = filtered.filter((i) => i.createdBy === "owner");
    } else if (source === "admin") {
      filtered = filtered.filter((i) => i.createdBy === "super_admin");
    }

    // Filter by Owner (when selected)
    if (ownerUid) {
      const ownerInfo = ownersMap.get(ownerUid);
      filtered = filtered.filter(
        (i) => i.ownerUid === ownerUid || (ownerInfo?.shopId && i.shopId === ownerInfo.shopId),
      );
    }

    // Filter by Bill Type (b2b / b2c)
    if (billType && billType !== "all") {
      filtered = filtered.filter((i) => i.billType.toLowerCase() === billType.toLowerCase());
    }

    // Filter by Payment Status
    if (paymentStatus && paymentStatus !== "all") {
      filtered = filtered.filter((i) => i.paymentStatus.toLowerCase() === paymentStatus.toLowerCase());
    }

    // Filter by Search Query
    if (query) {
      filtered = filtered.filter((i) =>
        i.invoiceNumber.toLowerCase().includes(query) ||
        i.customerName.toLowerCase().includes(query) ||
        i.customerPhone.toLowerCase().includes(query) ||
        i.businessName.toLowerCase().includes(query) ||
        i.ownerName.toLowerCase().includes(query) ||
        i.shopId.toLowerCase().includes(query) ||
        (i.gstNumber && i.gstNumber.toLowerCase().includes(query)),
      );
    }

    // Filter by Date Range
    if (fromDate) {
      const fromTime = new Date(fromDate).getTime();
      if (!Number.isNaN(fromTime)) {
        filtered = filtered.filter((i) => new Date(i.date).getTime() >= fromTime);
      }
    }
    if (toDate) {
      const toTime = new Date(toDate).getTime() + 86400000; // end of day
      if (!Number.isNaN(toTime)) {
        filtered = filtered.filter((i) => new Date(i.date).getTime() <= toTime);
      }
    }

    // Sort by Date descending
    filtered.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    // 5. Paginate
    const total = filtered.length;
    const totalAmount = Number(filtered.reduce((sum, inv) => sum + inv.grandTotal, 0).toFixed(2));
    const startIndex = (page - 1) * pageSize;
    const paginatedInvoices = filtered.slice(startIndex, startIndex + pageSize);

    // 6. Build owner summaries list for Owner-wise browsing cards
    const ownersList = Array.from(ownersMap.entries()).map(([uid, meta]) => {
      const stats = ownerCountsMap.get(uid) || { count: 0, totalAmount: 0 };
      return {
        uid,
        ownerName: meta.ownerName,
        businessName: meta.businessName,
        shopId: meta.shopId,
        email: meta.email,
        mobileNumber: meta.mobileNumber,
        address: meta.address,
        invoiceCount: stats.count,
        totalAmount: Number(stats.totalAmount.toFixed(2)),
      };
    });

    return NextResponse.json({
      invoices: paginatedInvoices,
      total,
      totalAmount,
      adminInvoicesCount,
      ownerInvoicesCount,
      allInvoicesCount: ownerInvoicesCount,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      owners: ownersList,
    });
  } catch (error) {
    console.error("[Invoices API] GET error:", error);
    return apiError(error instanceof Error ? error.message : "Failed to load invoices.", 500);
  }
}

export async function POST(request: Request) {
  const { admin, response } = await requireSuperAdmin();
  if (response) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON body.", 400);
  }

  const { valid, errors, value } = validateInvoiceCreateInput(body);
  if (!valid || !value) {
    return NextResponse.json({ error: "Validation failed.", errors }, { status: 400 });
  }

  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    // 1. Verify selected owner exists
    const ownerDoc = await db.collection(OWNER_COLLECTION).doc(value.ownerUid).get();
    if (!ownerDoc.exists) {
      return apiError("The selected Business Owner does not exist.", 404);
    }
    const ownerData = ownerDoc.data() || {};
    const shopId = String(ownerData.shopId || ownerData.businessId || value.ownerUid);
    const ownerName = String(ownerData.ownerName || ownerData.name || "Business Owner");
    const businessName = String(ownerData.businessName || "Business");

    // 2. Calculate final totals
    const totals = calculateInvoiceTotals(value.items, value.discount, value.gst);

    // 3. Atomically allocate sequence and store invoice in Firestore
    const invoiceDate = value.date ? new Date(value.date) : new Date();
    const invoiceRef = db.collection(INVOICE_COLLECTION).doc();

    const createdInvoice = await db.runTransaction(async (transaction) => {
      const { nextSequence, invoiceNumber, counterRef } = await readNextInvoiceSequence(
        transaction,
        db,
        invoiceDate,
      );

      commitInvoiceSequence(transaction, counterRef, nextSequence);

      const invoicePayload = {
        id: invoiceRef.id,
        invoiceNumber,
        shopId,
        planId: value.planId || null,
        planName: value.planName || null,
        ownerUid: value.ownerUid,
        ownerName,
        businessName,
        customerName: value.customerName,
        customerPhone: value.customerPhone,
        customerEmail: value.customerEmail || null,
        customerAddress: value.customerAddress || null,
        date: invoiceDate.toISOString(),
        dueDate: value.dueDate || null,
        items: value.items.map((it) => ({
          productId: it.productId || `prod_${Date.now()}`,
          productName: it.productName,
          quantity: it.quantity,
          sellingPrice: it.sellingPrice,
          price: it.sellingPrice,
          discount: it.discount || 0,
          total: Number(((it.quantity * it.sellingPrice) - (it.discount || 0)).toFixed(2)),
        })),
        discount: value.discount || 0,
        gst: value.gst || 0,
        subtotal: totals.subtotal,
        totalDiscount: totals.totalDiscount,
        totalGst: totals.totalGst,
        grandTotal: totals.grandTotal,
        paymentMethod: value.paymentMethod || "Cash",
        paymentStatus: value.paymentStatus || "completed",
        invoiceType: "Sale",
        billType: value.billType || "b2c",
        gstNumber: value.gstNumber || null,
        panNumber: value.panNumber || null,
        notes: value.notes || null,
        createdBy: "super_admin",
        creatorRole: "super_admin",
        creatorUid: admin?.uid || "super-admin",
        creatorEmail: admin?.email || "admin@tgsoft.com",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      transaction.set(invoiceRef, invoicePayload);

      return {
        ...invoicePayload,
        createdAt: invoiceDate.toISOString(),
        updatedAt: invoiceDate.toISOString(),
      };
    });

    return NextResponse.json({
      ok: true,
      invoice: createdInvoice,
    });
  } catch (error) {
    console.error("[Invoices API] POST error:", error);
    return apiError(error instanceof Error ? error.message : "Failed to create invoice.", 500);
  }
}

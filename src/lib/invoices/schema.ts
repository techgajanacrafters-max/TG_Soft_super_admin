import { Timestamp } from "firebase-admin/firestore";

export const INVOICE_COLLECTION = "invoices";
export const INVOICE_COUNTER_COLLECTION = "platform_counters";
export const INVOICE_COUNTER_DOC = "invoice_numbers";

export type InvoiceSource = "all" | "admin" | "owner";
export type BillType = "b2b" | "b2c" | "standard";
export type InvoicePaymentStatus = "paid" | "completed" | "pending" | "unpaid";
export type InvoicePaymentMethod = "Cash" | "UPI" | "Bank Transfer" | "Credit" | "Cheque" | "Other";

export interface InvoiceLineItem {
  productId?: string;
  productName: string;
  quantity: number;
  sellingPrice: number;
  price?: number;
  discount: number;
  total?: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  shopId: string;
  planId?: string | null;
  planName?: string | null;
  ownerUid: string;
  ownerName: string;
  businessName: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  customerAddress?: string | null;
  date: string; // ISO string
  deliveryDate?: string | null;
  dueDate?: string | null;
  items: InvoiceLineItem[];
  discount: number;
  gst: number;
  subtotal: number;
  totalDiscount: number;
  totalGst: number;
  grandTotal: number;
  paymentMethod: string;
  paymentStatus: InvoicePaymentStatus;
  invoiceType: string; // 'Sale' | 'Purchase'
  billType: BillType;
  gstNumber?: string | null;
  panNumber?: string | null;
  notes?: string | null;
  createdBy: "super_admin" | "owner";
  creatorRole: "super_admin" | "owner";
  creatorUid?: string | null;
  creatorEmail?: string | null;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export interface InvoiceCreateInput {
  ownerUid: string;
  planId?: string;
  planName?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  date?: string;
  dueDate?: string;
  items: Array<{
    productId?: string;
    productName: string;
    quantity: number;
    sellingPrice: number;
    discount?: number;
  }>;
  discount?: number;
  gst?: number;
  paymentMethod?: string;
  paymentStatus?: InvoicePaymentStatus;
  billType?: BillType;
  gstNumber?: string;
  panNumber?: string;
  notes?: string;
}

export interface InvoiceFilterParams {
  source?: InvoiceSource;
  ownerUid?: string;
  q?: string;
  fromDate?: string;
  toDate?: string;
  billType?: string;
  paymentStatus?: string;
  page?: number;
  pageSize?: number;
}

export interface OwnerInvoiceSummary {
  uid: string;
  ownerName: string;
  businessName: string;
  shopId: string;
  email?: string;
  mobileNumber?: string;
  address?: string;
  invoiceCount: number;
  totalAmount: number;
}

/**
 * Calculates subtotal, discounts, GST and grand total according to standard billing logic.
 */
export function calculateInvoiceTotals(
  items: Array<{ quantity: number; sellingPrice: number; discount?: number }>,
  overallDiscount = 0,
  gstRate = 0,
) {
  let subtotal = 0;
  let itemsDiscount = 0;

  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.sellingPrice) || 0);
    const disc = Math.max(0, Number(item.discount) || 0);
    subtotal += qty * price;
    itemsDiscount += disc;
  }

  const safeOverallDiscount = Math.max(0, Number(overallDiscount) || 0);
  const totalDiscount = itemsDiscount + safeOverallDiscount;
  const taxableAmount = Math.max(0, subtotal - totalDiscount);
  const safeGstRate = Math.max(0, Number(gstRate) || 0);
  const totalGst = Number(((taxableAmount * safeGstRate) / 100).toFixed(2));
  const grandTotal = Number((taxableAmount + totalGst).toFixed(2));

  return {
    subtotal: Number(subtotal.toFixed(2)),
    totalDiscount: Number(totalDiscount.toFixed(2)),
    taxableAmount: Number(taxableAmount.toFixed(2)),
    totalGst,
    grandTotal,
  };
}

/**
 * Validates invoice creation input.
 */
export function validateInvoiceCreateInput(input: unknown): {
  valid: boolean;
  errors: Record<string, string>;
  value?: InvoiceCreateInput;
} {
  const errors: Record<string, string> = {};

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: { form: "Invalid invoice payload." } };
  }

  const data = input as Record<string, unknown>;

  const ownerUid = typeof data.ownerUid === "string" ? data.ownerUid.trim() : "";
  if (!ownerUid) {
    errors.ownerUid = "Please select a Business Owner.";
  }

  const customerName = typeof data.customerName === "string" ? data.customerName.trim() : "";
  if (!customerName) {
    errors.customerName = "Customer name is required.";
  }

  const customerPhone = typeof data.customerPhone === "string" ? data.customerPhone.trim() : "";
  if (!customerPhone) {
    errors.customerPhone = "Customer phone is required.";
  }

  const items = Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) {
    errors.items = "At least one invoice line item is required.";
  } else if (items.length > 30) {
    errors.items = "An invoice cannot contain more than 30 line items.";
  } else {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || typeof it !== "object") {
        errors[`item_${i}`] = `Item ${i + 1} is invalid.`;
        continue;
      }
      const pName = typeof it.productName === "string" ? it.productName.trim() : "";
      if (!pName) {
        errors[`item_${i}_name`] = `Item ${i + 1} name is required.`;
      }
      const qty = Number(it.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        errors[`item_${i}_qty`] = `Item ${i + 1} quantity must be greater than 0.`;
      }
      const price = Number(it.sellingPrice);
      if (!Number.isFinite(price) || price < 0) {
        errors[`item_${i}_price`] = `Item ${i + 1} price cannot be negative.`;
      }
    }
  }

  const billType = (data.billType as BillType) || "b2c";
  if (billType === "b2b") {
    const gstin = typeof data.gstNumber === "string" ? data.gstNumber.trim() : "";
    if (!gstin) {
      errors.gstNumber = "GSTIN is required for B2B invoices.";
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    value: {
      ownerUid,
      planId: typeof data.planId === "string" ? data.planId.trim() : undefined,
      planName: typeof data.planName === "string" ? data.planName.trim() : undefined,
      customerName,
      customerPhone,
      customerEmail: typeof data.customerEmail === "string" ? data.customerEmail.trim() : undefined,
      customerAddress: typeof data.customerAddress === "string" ? data.customerAddress.trim() : undefined,
      date: typeof data.date === "string" ? data.date.trim() : undefined,
      dueDate: typeof data.dueDate === "string" ? data.dueDate.trim() : undefined,
      items: items.map((it: any) => ({
        productId: typeof it.productId === "string" ? it.productId.trim() : undefined,
        productName: String(it.productName).trim(),
        quantity: Math.max(1, Number(it.quantity) || 1),
        sellingPrice: Math.max(0, Number(it.sellingPrice) || 0),
        discount: Math.max(0, Number(it.discount) || 0),
      })),
      discount: Math.max(0, Number(data.discount) || 0),
      gst: Math.max(0, Number(data.gst) || 0),
      paymentMethod: typeof data.paymentMethod === "string" ? data.paymentMethod.trim() : "Cash",
      paymentStatus: (data.paymentStatus as InvoicePaymentStatus) || "completed",
      billType,
      gstNumber: typeof data.gstNumber === "string" ? data.gstNumber.trim().toUpperCase() : undefined,
      panNumber: typeof data.panNumber === "string" ? data.panNumber.trim().toUpperCase() : undefined,
      notes: typeof data.notes === "string" ? data.notes.trim() : undefined,
    },
  };
}

import { FieldValue, Timestamp } from "firebase-admin/firestore";

export const PAYMENT_COLLECTION = "payments";
export const PAYMENT_COUNTER_COLLECTION = "platform_counters";
export const PAYMENT_COUNTER_DOC = "payment_receipts";

export const PAYMENT_METHODS = [
  "cash",
  "upi",
  "bank_transfer",
  "other",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  "completed",
  "pending",
  "failed",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface PaymentRecord {
  id: string;
  paymentReference: string;
  ownerUid: string;
  ownerName: string;
  businessName: string;
  shopId: string;
  email: string;
  planId?: string;
  planName?: string;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentDate: Timestamp;
  transactionReference: string;
  notes: string;
  receivedByUid: string;
  receivedByEmail: string | null;
  status: PaymentStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentInput {
  ownerUid: string;
  amount: number;
  currency?: string;
  paymentMethod: PaymentMethod;
  paymentDate?: string | Date;
  transactionReference: string;
  notes?: string;
  status?: PaymentStatus;
}

export interface PaymentUpdateInput {
  amount?: number;
  paymentMethod?: PaymentMethod;
  paymentDate?: string | Date;
  transactionReference?: string;
  notes?: string;
  status?: PaymentStatus;
}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === "string" && PAYMENT_METHODS.includes(value as PaymentMethod);
}

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return typeof value === "string" && PAYMENT_STATUSES.includes(value as PaymentStatus);
}

export function validatePaymentInput(input: unknown): {
  valid: boolean;
  errors: Record<string, string>;
  value?: {
    ownerUid: string;
    amount: number;
    currency: string;
    paymentMethod: PaymentMethod;
    paymentDate: Date;
    transactionReference: string;
    notes: string;
    status: PaymentStatus;
  };
} {
  const errors: Record<string, string> = {};

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: { form: "Invalid payment payload." } };
  }

  const data = input as Record<string, unknown>;

  const ownerUid = typeof data.ownerUid === "string" ? data.ownerUid.trim() : "";
  if (!ownerUid || !/^[A-Za-z0-9_-]{1,128}$/.test(ownerUid)) {
    errors.ownerUid = "A valid Owner must be selected.";
  }

  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    errors.amount = "Payment amount must be greater than zero and realistic.";
  }

  const currency = typeof data.currency === "string" && data.currency.trim().length === 3
    ? data.currency.trim().toUpperCase()
    : "INR";

  const paymentMethod = data.paymentMethod;
  if (!isPaymentMethod(paymentMethod)) {
    errors.paymentMethod = "Select a valid payment method (cash, upi, bank_transfer, other).";
  }

  const transactionReference = typeof data.transactionReference === "string"
    ? data.transactionReference.trim()
    : "";
  if (transactionReference.length < 3 || transactionReference.length > 200) {
    errors.transactionReference = "Transaction/reference ID must be between 3 and 200 characters.";
  }

  const notes = typeof data.notes === "string" ? data.notes.trim() : "";
  if (notes.length > 500) {
    errors.notes = "Notes cannot exceed 500 characters.";
  }

  let paymentDate = new Date();
  if (data.paymentDate) {
    const parsed = new Date(String(data.paymentDate));
    if (Number.isNaN(parsed.getTime())) {
      errors.paymentDate = "Payment date is invalid.";
    } else {
      paymentDate = parsed;
    }
  }

  const status = data.status ? data.status : "completed";
  if (!isPaymentStatus(status)) {
    errors.status = "Payment status is invalid.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    value: {
      ownerUid,
      amount: Math.round(amount * 100) / 100,
      currency,
      paymentMethod: paymentMethod as PaymentMethod,
      paymentDate,
      transactionReference,
      notes,
      status: status as PaymentStatus,
    },
  };
}

export function validatePaymentUpdateInput(input: unknown): {
  valid: boolean;
  errors: Record<string, string>;
  value?: {
    amount?: number;
    paymentMethod?: PaymentMethod;
    paymentDate?: Date;
    transactionReference?: string;
    notes?: string;
    status?: PaymentStatus;
  };
} {
  const errors: Record<string, string> = {};

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: { form: "Invalid payment update payload." } };
  }

  const data = input as Record<string, unknown>;
  const value: {
    amount?: number;
    paymentMethod?: PaymentMethod;
    paymentDate?: Date;
    transactionReference?: string;
    notes?: string;
    status?: PaymentStatus;
  } = {};

  if ("amount" in data && data.amount !== undefined) {
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      errors.amount = "Payment amount must be greater than zero and realistic.";
    } else {
      value.amount = Math.round(amount * 100) / 100;
    }
  }

  if ("paymentMethod" in data && data.paymentMethod !== undefined) {
    if (!isPaymentMethod(data.paymentMethod)) {
      errors.paymentMethod = "Select a valid payment method (cash, upi, bank_transfer, other).";
    } else {
      value.paymentMethod = data.paymentMethod;
    }
  }

  if ("transactionReference" in data && data.transactionReference !== undefined) {
    const txn = typeof data.transactionReference === "string" ? data.transactionReference.trim() : "";
    if (txn.length < 3 || txn.length > 200) {
      errors.transactionReference = "Transaction/reference ID must be between 3 and 200 characters.";
    } else {
      value.transactionReference = txn;
    }
  }

  if ("notes" in data && data.notes !== undefined) {
    const notes = typeof data.notes === "string" ? data.notes.trim() : "";
    if (notes.length > 500) {
      errors.notes = "Notes cannot exceed 500 characters.";
    } else {
      value.notes = notes;
    }
  }

  if ("paymentDate" in data && data.paymentDate !== undefined) {
    const parsed = new Date(String(data.paymentDate));
    if (Number.isNaN(parsed.getTime())) {
      errors.paymentDate = "Payment date is invalid.";
    } else {
      value.paymentDate = parsed;
    }
  }

  if ("status" in data && data.status !== undefined) {
    if (!isPaymentStatus(data.status)) {
      errors.status = "Payment status is invalid.";
    } else {
      value.status = data.status;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, errors: {}, value };
}

export function formatReceiptSequence(seq: number): string {
  const num = Math.max(1, Math.floor(Number(seq) || 1));
  return String(num).padStart(4, "0");
}

export function generatePaymentReceiptNumber(seqOrDate: number | Date = 1, index = 1): string {
  if (typeof seqOrDate === "number") {
    return formatReceiptSequence(seqOrDate);
  }
  return formatReceiptSequence(index);
}

export async function allocateNextReceiptNumber(
  transaction: FirebaseFirestore.Transaction,
  db: FirebaseFirestore.Firestore,
): Promise<string> {
  const counterRef = db.collection(PAYMENT_COUNTER_COLLECTION).doc(PAYMENT_COUNTER_DOC);
  const counterDoc = await transaction.get(counterRef);

  let nextSequence = 1;
  if (counterDoc.exists) {
    const current = Number(counterDoc.data()?.currentSequence);
    if (Number.isFinite(current) && current > 0) {
      nextSequence = Math.floor(current) + 1;
    }
  } else {
    const snapshot = await db.collection(PAYMENT_COLLECTION).select("paymentReference").get();
    let maxSeq = 0;
    for (const doc of snapshot.docs) {
      const ref = doc.data().paymentReference;
      if (typeof ref === "string" && /^\d+$/.test(ref.trim())) {
        const val = parseInt(ref.trim(), 10);
        if (Number.isFinite(val) && val > maxSeq) {
          maxSeq = val;
        }
      }
    }
    nextSequence = maxSeq + 1;
  }

  transaction.set(
    counterRef,
    {
      currentSequence: nextSequence,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  return formatReceiptSequence(nextSequence);
}

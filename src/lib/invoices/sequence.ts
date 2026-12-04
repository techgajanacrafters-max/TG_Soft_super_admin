import { FieldValue } from "firebase-admin/firestore";
import { INVOICE_COLLECTION, INVOICE_COUNTER_COLLECTION, INVOICE_COUNTER_DOC } from "./schema";

/**
 * Computes financial year string like '2026-27'
 */
export function getFinancialYearString(date = new Date()): string {
  const month = date.getMonth(); // 0-indexed, 0 = Jan, 3 = Apr
  const year = date.getFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  return `${startYear}-${String(endYear).slice(-2)}`;
}

/**
 * Formats sequence into invoice number like 'INV-2026-00001' or '2026-27/00001'
 */
export function formatInvoiceNumber(seq: number, date = new Date()): string {
  const fy = getFinancialYearString(date);
  const padded = String(Math.max(1, Math.floor(seq))).padStart(5, "0");
  return `${fy}/${padded}`;
}

/**
 * Reads next sequence atomically within a Firestore transaction.
 */
export async function readNextInvoiceSequence(
  transaction: FirebaseFirestore.Transaction,
  db: FirebaseFirestore.Firestore,
  date = new Date(),
): Promise<{ nextSequence: number; invoiceNumber: string; counterRef: FirebaseFirestore.DocumentReference }> {
  const fy = getFinancialYearString(date);
  const counterDocId = `invoices_${fy}`;
  const counterRef = db.collection(INVOICE_COUNTER_COLLECTION).doc(counterDocId);
  const counterDoc = await transaction.get(counterRef);

  let nextSequence = 1;
  if (counterDoc.exists) {
    const current = Number(counterDoc.data()?.currentSequence);
    if (Number.isFinite(current) && current > 0) {
      nextSequence = Math.floor(current) + 1;
    }
  } else {
    // Scan existing invoices to find the maximum existing sequence for this FY
    const snapshot = await db.collection(INVOICE_COLLECTION).select("invoiceNumber").get();
    let maxSeq = 0;
    for (const doc of snapshot.docs) {
      const invNum = doc.data()?.invoiceNumber;
      if (typeof invNum === "string") {
        const parts = invNum.split("/");
        if (parts.length === 2 && parts[0] === fy && /^\d+$/.test(parts[1])) {
          const val = parseInt(parts[1], 10);
          if (val > maxSeq) maxSeq = val;
        } else {
          // Check alternative INV-YYYY-XXXXX format
          const match = invNum.match(/(\d+)$/);
          if (match) {
            const val = parseInt(match[1], 10);
            if (val > maxSeq) maxSeq = val;
          }
        }
      }
    }
    nextSequence = maxSeq + 1;
  }

  const invoiceNumber = formatInvoiceNumber(nextSequence, date);
  return { nextSequence, invoiceNumber, counterRef };
}

/**
 * Commits sequence increment during write phase of transaction.
 */
export function commitInvoiceSequence(
  transaction: FirebaseFirestore.Transaction,
  counterRef: FirebaseFirestore.DocumentReference,
  nextSequence: number,
) {
  transaction.set(
    counterRef,
    {
      currentSequence: nextSequence,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
}

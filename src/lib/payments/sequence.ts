import { FieldValue } from "firebase-admin/firestore";
import { PAYMENT_COLLECTION } from "./schema";

export const PAYMENT_COUNTER_COLLECTION = "platform_counters";
export const PAYMENT_COUNTER_DOC = "payment_receipts";

/**
 * Formats a sequence number into a 4-digit zero-padded string (0001, 0002, ...).
 * If the number exceeds 4 digits (e.g. 10000), it is not truncated.
 */
export function formatReceiptSequence(seq: number): string {
  const num = Math.max(1, Math.floor(Number(seq) || 1));
  return String(num).padStart(4, "0");
}

/**
 * Reads the current sequence within a Firestore transaction and computes the next sequence.
 * Must be called during the READ phase of the transaction.
 */
export async function readNextReceiptSequence(
  transaction: FirebaseFirestore.Transaction,
  db: FirebaseFirestore.Firestore,
): Promise<{ nextSequence: number; receiptNumber: string; counterRef: FirebaseFirestore.DocumentReference }> {
  const counterRef = db.collection(PAYMENT_COUNTER_COLLECTION).doc(PAYMENT_COUNTER_DOC);
  const counterDoc = await transaction.get(counterRef);

  let nextSequence = 1;
  if (counterDoc.exists) {
    const current = Number(counterDoc.data()?.currentSequence);
    if (Number.isFinite(current) && current > 0) {
      nextSequence = Math.floor(current) + 1;
    }
  } else {
    // If the counter document does not exist yet, find max sequence from existing sequential payment references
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

  const receiptNumber = formatReceiptSequence(nextSequence);
  return { nextSequence, receiptNumber, counterRef };
}

/**
 * Commits the sequence increment within a Firestore transaction during the WRITE phase.
 */
export function commitReceiptSequence(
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

import { FieldPath, type DocumentData, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getAdminFirestore } from "@/lib/firebase/admin";
import {
  SUBSCRIPTION_COLLECTION,
  SUBSCRIPTION_HISTORY_COLLECTION,
  calculateRemainingDays,
  calculateTotalDurationDays,
  effectiveSubscriptionStatus,
  isStoredSubscriptionStatus,
} from "@/lib/subscriptions/schema";
import { PAYMENT_COLLECTION } from "@/lib/payments/schema";

export const dynamic = "force-dynamic";
const PAGE_LIMIT = 500;
const MAX_HISTORY_RECORDS = 10_000;

export async function GET(_request: Request, context: RouteContext<"/api/admin/subscriptions/[uid]">) {
  const { response } = await requireSuperAdmin();
  if (response) return response;
  const { uid } = await context.params;
  if (!uid || uid.includes("/")) return apiError("Owner UID is invalid.", 400);
  const db = getAdminFirestore();
  if (!db) return apiError("Firebase Admin Firestore is not configured.", 503);

  try {
    const [subscription, history, paymentsSnap] = await Promise.all([
      db.collection(SUBSCRIPTION_COLLECTION).doc(uid).get(),
      readHistory(db.collection(SUBSCRIPTION_HISTORY_COLLECTION).where("ownerUid", "==", uid)),
      db.collection(PAYMENT_COLLECTION).where("ownerUid", "==", uid).limit(50).get(),
    ]);
    if (subscription.exists && subscription.get("ownerUid") !== uid) {
      return apiError("Subscription owner mapping is inconsistent.", 409);
    }
    const now = new Date();
    const subData = subscription.data();
    const storedStatus = subData?.status;
    const computedStatus = (subscription.exists && isStoredSubscriptionStatus(storedStatus))
      ? effectiveSubscriptionStatus(storedStatus, subData?.expiresAt, now)
      : (storedStatus ?? null);

    const startAtIso = iso(subscription.get("startAt"));
    const expiresAtIso = iso(subscription.get("expiresAt"));
    const renewalAtIso = iso(subscription.get("renewalAt"));
    const remainingDays = calculateRemainingDays(subscription.get("expiresAt"), now);
    const totalDurationDays = calculateTotalDurationDays(
      subscription.get("startAt"),
      subscription.get("expiresAt"),
    );

    const payments = paymentsSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        paymentReference: data.paymentReference || doc.id,
        amount: Number(data.amount || 0),
        currency: data.currency || "INR",
        paymentMethod: data.paymentMethod,
        paymentDate: iso(data.paymentDate),
        transactionReference: data.transactionReference || "—",
        notes: data.notes || "",
        status: data.status || "completed",
        receivedByEmail: data.receivedByEmail || null,
      };
    }).sort((a, b) => String(b.paymentDate ?? "").localeCompare(String(a.paymentDate ?? "")));

    return NextResponse.json({
      subscription: subscription.exists ? {
        ...subData,
        status: computedStatus,
        storedStatus,
        startAt: startAtIso,
        expiresAt: expiresAtIso,
        renewalAt: renewalAtIso,
        remainingDays,
        totalDurationDays,
        createdAt: iso(subscription.get("createdAt")),
        updatedAt: iso(subscription.get("updatedAt")),
      } : null,
      payments,
      history: history.map((record) => ({
        ...record.data(),
        previousExpiryDate: iso(record.get("previousExpiryDate")),
        newExpiryDate: iso(record.get("newExpiryDate")),
        timestamp: iso(record.get("timestamp")),
      })).sort((left, right) =>
        String(right.timestamp ?? "").localeCompare(String(left.timestamp ?? ""))
      ),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Subscription history API] Could not load owner history.", error);
    return apiError("Subscription and history could not be loaded.", 500);
  }
}

async function readHistory(
  query: FirebaseFirestore.Query,
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const records: QueryDocumentSnapshot<DocumentData>[] = [];
  let pageQuery = query.orderBy(FieldPath.documentId()).limit(PAGE_LIMIT);
  while (true) {
    const page = await pageQuery.get();
    records.push(...page.docs);
    if (records.length > MAX_HISTORY_RECORDS) {
      throw new Error("Owner subscription history exceeds the supported record limit.");
    }
    if (page.size < PAGE_LIMIT) return records;
    pageQuery = query.orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_LIMIT);
  }
}

function iso(value: unknown): string | null {
  if (value && typeof value === "object" && "toDate" in value &&
      typeof value.toDate === "function") return value.toDate().toISOString();
  return null;
}

function apiError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

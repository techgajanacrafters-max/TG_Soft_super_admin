import { FieldPath, type DocumentData, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase/admin";
import {
  OWNER_COLLECTION,
  toOwnerProfile,
  type OwnerProfile,
  type OwnerStatus,
} from "./schema";
import {
  effectiveSubscriptionStatus,
  isStoredSubscriptionStatus,
} from "@/lib/subscriptions/schema";

const PAGE_SIZE = 500;
const MAX_OWNER_RECORDS = 10_000;

export interface OwnerListItem extends OwnerProfile {
  hasSubscription: boolean;
  planId: string | null;
  planName: string | null;
  subscriptionStatus: string | null;
}

export interface OwnerListResult {
  owners: OwnerListItem[];
  total: number;
  page: number;
  pageSize: number;
}

async function readAllDocuments(
  collection: FirebaseFirestore.CollectionReference,
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const documents: QueryDocumentSnapshot<DocumentData>[] = [];
  let query = collection.orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
  while (true) {
    const page = await query.get();
    documents.push(...page.docs);
    if (documents.length > MAX_OWNER_RECORDS) {
      throw new Error(`The ${collection.id} collection exceeds the supported ${MAX_OWNER_RECORDS} records.`);
    }
    if (page.size < PAGE_SIZE) return documents;
    query = collection.orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_SIZE);
  }
}

async function readAuthStatuses(uids: string[]): Promise<Map<string, boolean | null>> {
  const auth = getAdminAuth();
  if (!auth) throw new Error("Firebase Admin Auth is not configured.");
  const result = new Map<string, boolean | null>();
  for (let offset = 0; offset < uids.length; offset += 1000) {
    const chunk = uids.slice(offset, offset + 1000);
    const users = await auth.getUsers(chunk.map((uid) => ({ uid })));
    for (const user of users.users) result.set(user.uid, user.disabled);
    for (const missing of users.notFound) {
      if ("uid" in missing) result.set(missing.uid, null);
    }
  }
  return result;
}

function matchesSearch(owner: OwnerProfile, query: string): boolean {
  if (!query) return true;
  return [
    owner.ownerName,
    owner.businessName,
    owner.email,
    owner.mobileNumber,
    owner.shopId,
  ].some((value) => value.toLocaleLowerCase().includes(query));
}

export async function listOwners(options: {
  query: string;
  status: string;
  planId: string;
  page: number;
  pageSize: number;
}): Promise<OwnerListResult> {
  const db = getAdminFirestore();
  if (!db) throw new Error("Firebase Admin Firestore is not configured.");
  const [ownerDocs, subscriptionDocs] = await Promise.all([
    readAllDocuments(db.collection(OWNER_COLLECTION)),
    readAllDocuments(db.collection("subscriptions")),
  ]);
  const authStatuses = await readAuthStatuses(ownerDocs.map((doc) => doc.id));
  const subscriptions = new Map(subscriptionDocs.map((doc) => [doc.id, doc.data()]));
  const query = options.query.trim().toLocaleLowerCase();
  const owners = ownerDocs.map((doc): OwnerListItem => {
    const owner = toOwnerProfile(doc.id, doc.data(), authStatuses.get(doc.id) ?? null);
    const subscription = subscriptions.get(owner.uid);
    return {
      ...owner,
      hasSubscription: Boolean(subscription),
      planId: typeof subscription?.planId === "string" ? subscription.planId : null,
      planName: typeof subscription?.planSnapshot?.name === "string"
        ? subscription.planSnapshot.name
        : null,
      subscriptionStatus: subscription && isStoredSubscriptionStatus(subscription.status)
        ? effectiveSubscriptionStatus(subscription.status, subscription.expiresAt, new Date())
        : null,
    };
  }).filter((owner) =>
    matchesSearch(owner, query) &&
    (options.status === "all" || owner.accountStatus === options.status) &&
    (!options.planId || owner.planId === options.planId)
  ).sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  const start = (options.page - 1) * options.pageSize;
  return {
    owners: owners.slice(start, start + options.pageSize),
    total: owners.length,
    page: options.page,
    pageSize: options.pageSize,
  };
}

export async function getOwner(uid: string): Promise<{
  owner: OwnerProfile;
  data: FirebaseFirestore.DocumentData;
}> {
  const db = getAdminFirestore();
  const auth = getAdminAuth();
  if (!db) throw new Error("Firebase Admin SDK is not configured.");

  const ownerRef = db.collection(OWNER_COLLECTION).doc(uid);
  let snapshot: FirebaseFirestore.DocumentSnapshot = await ownerRef.get();

  // If not found by document ID, try finding by uid field or shopId field
  if (!snapshot.exists) {
    const byUidSnap = await db.collection(OWNER_COLLECTION).where("uid", "==", uid).limit(1).get();
    if (!byUidSnap.empty) {
      snapshot = byUidSnap.docs[0];
    } else {
      const byShopSnap = await db.collection(OWNER_COLLECTION).where("shopId", "==", uid).limit(1).get();
      if (!byShopSnap.empty) {
        snapshot = byShopSnap.docs[0];
      }
    }
  }

  if (!snapshot.exists) throw new OwnerNotFoundError();
  const data = snapshot.data();
  if (!data) throw new Error(`Owner profile ${uid} has no data.`);

  // Safely check auth user status without throwing unhandled exceptions
  let authDisabled: boolean | null = null;
  if (auth) {
    try {
      const authUser = await auth.getUser(uid).catch(() => null);
      authDisabled = authUser?.disabled ?? null;
    } catch {
      authDisabled = null;
    }
  }

  // Attempt strict toOwnerProfile, fall back gracefully to backward-compatible field extraction
  let owner: OwnerProfile;
  try {
    owner = toOwnerProfile(snapshot.id, data, authDisabled);
  } catch {
    const resolvedUid = typeof data.uid === "string" && data.uid ? data.uid : snapshot.id;
    const shopId = typeof data.shopId === "string" && data.shopId
      ? data.shopId
      : typeof data.businessId === "string" && data.businessId
        ? data.businessId
        : resolvedUid;

    owner = {
      uid: resolvedUid,
      shopId,
      ownerName: String(data.ownerName || data.name || data.displayName || "Owner"),
      businessName: String(data.businessName || data.shopName || "Business"),
      email: String(data.email || ""),
      mobileNumber: String(data.mobileNumber || data.phone || data.mobile || data.phoneNumber || ""),
      address: typeof data.address === "string" ? data.address : typeof data.shopAddress === "string" ? data.shopAddress : "",
      logoUrl: typeof data.logoUrl === "string" ? data.logoUrl : null,
      createdAt: typeof data.createdAt === "string"
        ? data.createdAt
        : data.createdAt && typeof data.createdAt.toDate === "function"
          ? data.createdAt.toDate().toISOString()
          : new Date().toISOString(),
      accountStatus: (data.accountStatus as any) || "active",
      accountStatusUpdatedAt: null,
    };
  }

  return {
    owner,
    data,
  };
}

export async function getOwnerOverview(uid: string) {
  const db = getAdminFirestore();
  if (!db) throw new Error("Firebase Admin Firestore is not configured.");
  const ownerSnapshot = await db.collection(OWNER_COLLECTION).doc(uid).get();
  if (!ownerSnapshot.exists) throw new OwnerNotFoundError();
  const ownerData = ownerSnapshot.data();
  if (!ownerData) throw new Error(`Owner profile ${uid} has no data.`);
  const owner = toOwnerProfile(uid, ownerData, null);
  const employees = db.collection("employees")
    .where("shopId", "==", owner.shopId)
    .where("adminId", "==", owner.uid);
  const products = db.collection("products").where("shopId", "==", owner.shopId);
  const invoices = db.collection("invoices").where("shopId", "==", owner.shopId);
  const attendance = db.collection("attendance_records").where("shopId", "==", owner.shopId);
  const [employeeData, productData, invoiceData, attendanceData] = await Promise.all([
    collectActivitySummary(employees),
    collectActivitySummary(products),
    collectInvoiceCustomers(invoices),
    collectActivitySummary(attendance),
  ]);

  return {
    employees: employeeData.count,
    customers: invoiceData.customerCount,
    products: productData.count,
    invoices: invoiceData.invoiceCount,
    monthlyInvoices: invoiceData.monthlyInvoices,
    customerCountNote: invoiceData.customerCount
      ? "Unique invoice customers, matched by phone number or name; no separate customer collection exists."
      : "No customer records are available in this shop's invoices.",
    lastActivity: latestIso(invoiceData.lastActivity, attendanceData.lastActivity, employeeData.lastActivity, productData.lastActivity),
  };
}

async function collectInvoiceCustomers(
  query: FirebaseFirestore.Query,
): Promise<{ customerCount: number; invoiceCount: number; monthlyInvoices: number; lastActivity: Date | null }> {
  const customers = new Set<string>();
  let lastActivity: Date | null = null;
  let invoiceCount = 0;
  let monthlyInvoices = 0;
  const now = new Date();
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const nextMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  let pageQuery = query.select("customerName", "customerPhone", "createdAt")
    .orderBy(FieldPath.documentId())
    .limit(PAGE_SIZE);
  let readCount = 0;
  while (true) {
    const page = await pageQuery.get();
    readCount += page.size;
    if (readCount > MAX_OWNER_RECORDS * 10) {
      throw new Error("Invoice overview exceeds the supported record limit.");
    }
    for (const doc of page.docs) {
      invoiceCount += 1;
      const data = doc.data();
      const phone = typeof data.customerPhone === "string"
        ? data.customerPhone.replace(/\D/g, "")
        : "";
      const name = typeof data.customerName === "string"
        ? data.customerName.trim().toLocaleLowerCase()
        : "";
      if (phone || name) customers.add(phone ? `phone:${phone}` : `name:${name}`);
      const activity = dateValue(data.createdAt);
      if (activity) {
        if (!lastActivity || activity > lastActivity) lastActivity = activity;
        if (activity.getTime() >= monthStart && activity.getTime() < nextMonthStart) {
          monthlyInvoices += 1;
        }
      }
    }
    if (page.size < PAGE_SIZE) {
      return {
        customerCount: customers.size,
        invoiceCount,
        monthlyInvoices,
        lastActivity,
      };
    }
    pageQuery = query.select("customerName", "customerPhone", "createdAt")
      .orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_SIZE);
  }
}

async function collectActivitySummary(
  query: FirebaseFirestore.Query,
): Promise<{ count: number; lastActivity: Date | null }> {
  let latest: Date | null = null;
  let count = 0;
  let pageQuery = query.select("updatedAt", "createdAt")
    .orderBy(FieldPath.documentId())
    .limit(PAGE_SIZE);
  let readCount = 0;
  while (true) {
    const page = await pageQuery.get();
    readCount += page.size;
    count += page.size;
    if (readCount > MAX_OWNER_RECORDS * 10) {
      throw new Error("Attendance overview exceeds the supported record limit.");
    }
    for (const doc of page.docs) {
      const data = doc.data();
      const activity = dateValue(data.updatedAt) ?? dateValue(data.createdAt);
      if (activity && (!latest || activity > latest)) latest = activity;
    }
    if (page.size < PAGE_SIZE) return { count, lastActivity: latest };
    pageQuery = query.select("updatedAt", "createdAt")
      .orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_SIZE);
  }
}

function dateValue(value: unknown): Date | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (value && typeof value === "object" && "toDate" in value &&
      typeof value.toDate === "function") {
    const result = value.toDate();
    return result instanceof Date && Number.isFinite(result.getTime()) ? result : null;
  }
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) return new Date(value);
  return null;
}

function latestIso(...values: (Date | null)[]): string | null {
  const latest = values.filter((value): value is Date => value !== null)
    .sort((left, right) => right.getTime() - left.getTime())[0];
  return latest?.toISOString() ?? null;
}

export class OwnerNotFoundError extends Error {}

export function isOwnerStatus(value: string): value is OwnerStatus {
  return value === "active" || value === "inactive" || value === "unknown";
}

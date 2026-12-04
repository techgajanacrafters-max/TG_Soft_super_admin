import { createHash } from "node:crypto";
import { FieldPath, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import {
  OWNER_COLLECTION,
  OWNER_REMOVAL_JOB_COLLECTION,
} from "./schema";
import {
  assertOwnerReferenceIsIsolated,
  OWNER_REFERENCE_FIELDS,
  ownerReferenceMatches,
  OwnerRemovalConflictError,
} from "./removal-schema";

const PAGE_SIZE = 500;
const MAX_OWNER_DOCUMENTS = 50_000;
const EXCLUDED_COLLECTIONS = new Set([
  "super_admin_subscription_plans",
  OWNER_REMOVAL_JOB_COLLECTION,
]);
const OWNER_KEYED_COLLECTIONS = new Set([
  OWNER_COLLECTION,
  "subscriptions",
  "admin_pin_secrets",
  "users",
  "admins",
  "employee_usage_counters",
  "resource_usage_counters",
  "subscription_resource_archives",
]);
const SHOP_HASHED_COLLECTIONS = new Set([
  "admin_pin_attempts",
  "employee_usage_counters",
  "resource_usage_counters",
]);

export async function findOwnerDocumentReferences(
  db: Firestore,
  uid: string,
  shopId: string,
): Promise<DocumentReference[]> {
  const collections = await db.listCollections();
  const references = new Map<string, DocumentReference>();

  const addReference = (
    reference: DocumentReference,
    data: Record<string, unknown>,
    directOwnerDocument = false,
  ) => {
    if (!directOwnerDocument && !ownerReferenceMatches(data, uid, shopId)) return;
    assertOwnerReferenceIsIsolated(data, uid, shopId);
    if (reference.parent.id === OWNER_COLLECTION && reference.id !== uid) {
      throw new OwnerRemovalConflictError(
        "Another owner profile references this Shop ID. No data was removed.",
      );
    }
    references.set(reference.path, reference);
    if (references.size > MAX_OWNER_DOCUMENTS) {
      throw new OwnerRemovalConflictError(
        `Owner data exceeds the supported ${MAX_OWNER_DOCUMENTS} root-document safety limit. No data was removed.`,
      );
    }
  };

  for (const collection of collections) {
    if (EXCLUDED_COLLECTIONS.has(collection.id)) continue;

    for (const field of OWNER_REFERENCE_FIELDS) {
      const values = field === "adminId" || field === "uid"
        ? [uid]
        : [...new Set([uid, shopId])];
      for (const value of values) {
        let query = collection.where(field, "==", value)
          .select(...OWNER_REFERENCE_FIELDS)
          .orderBy(FieldPath.documentId())
          .limit(PAGE_SIZE);
        while (true) {
          const page = await query.get();
          for (const document of page.docs) {
            addReference(document.ref, document.data());
          }
          if (page.size < PAGE_SIZE) break;
          query = collection.where(field, "==", value)
            .select(...OWNER_REFERENCE_FIELDS)
            .orderBy(FieldPath.documentId())
            .startAfter(page.docs[page.docs.length - 1])
            .limit(PAGE_SIZE);
        }
      }
    }

    if (OWNER_KEYED_COLLECTIONS.has(collection.id) ||
        SHOP_HASHED_COLLECTIONS.has(collection.id) ||
        collection.id === "shops" ||
        collection.id === "admin_pin_secrets") {
      const hashedShopKey = createHash("sha256").update(shopId, "utf8").digest("hex");
      const keys = collection.id === "shops" || collection.id === "admin_pin_secrets"
        ? [shopId]
        : collection.id === "admin_pin_attempts"
          ? [createHash("sha256").update(`${uid}\u0000${shopId}`).digest("hex")]
          : SHOP_HASHED_COLLECTIONS.has(collection.id)
            ? [hashedShopKey]
            : [uid];
      for (const key of keys) {
        const document = await collection.doc(key).get();
        const subcollections = await document.ref.listCollections();
        if (document.exists || subcollections.length > 0) {
          addReference(document.ref, document.data() ?? {}, true);
        }
      }
    }
  }

  return [...references.values()];
}

export async function recursivelyDeleteOwnerReferences(
  db: Firestore,
  references: DocumentReference[],
  ownerUid: string,
): Promise<number> {
  const ownerPath = `${OWNER_COLLECTION}/${ownerUid}`;
  const deletable = references.filter((reference) => reference.path !== ownerPath);
  for (let offset = 0; offset < deletable.length; offset += 20) {
    const batch = await Promise.allSettled(
      deletable.slice(offset, offset + 20).map(async (reference) => {
        try {
          await db.recursiveDelete(reference);
        } catch (error) {
          throw new OwnerReferenceDeletionError(reference.path, error);
        }
      }),
    );
    const failed = batch.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") {
      throw failed.reason;
    }
  }
  return deletable.length;
}

export class OwnerReferenceDeletionError extends Error {
  readonly firestoreCode: number | string | null;

  constructor(
    readonly documentPath: string,
    readonly firestoreError: unknown,
  ) {
    super(`Firestore could not delete owner-linked data at ${documentPath}.`);
    this.name = "OwnerReferenceDeletionError";
    this.firestoreCode = firestoreErrorCode(firestoreError);
  }
}

function firestoreErrorCode(error: unknown): number | string | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const candidate = error as Record<string, unknown>;
  const rawCode = candidate.code ?? (candidate.cause as Record<string, unknown> | undefined)?.code;
  if (typeof rawCode === "number" && Number.isInteger(rawCode)) return rawCode;
  if (typeof rawCode === "string") {
    if (/^\d+$/.test(rawCode.trim())) return Number(rawCode.trim());
    const normalized = rawCode.toLowerCase().replaceAll("_", "-");
    if (normalized.includes("permission-denied")) return "permission-denied";
    if (normalized.length > 0 && !normalized.includes("error:")) return normalized;
  }
  if (Array.isArray(candidate.errors) && candidate.errors.length > 0) {
    const nestedCode = firestoreErrorCode(candidate.errors[0]);
    if (nestedCode !== null) return nestedCode;
  }
  if (typeof candidate.message === "string") {
    if (/\b(7|permission[-_]denied)\b/i.test(candidate.message)) {
      return 7;
    }
  }
  return null;
}

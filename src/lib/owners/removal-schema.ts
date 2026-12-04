export const OWNER_REFERENCE_FIELDS = [
  "ownerUid",
  "ownerId",
  "businessOwnerId",
  "shopId",
  "businessId",
  "userId",
  "adminId",
  "uid",
] as const;
const STRONG_OWNER_FIELDS = [
  "ownerUid",
  "ownerId",
  "businessOwnerId",
  "businessId",
  "uid",
] as const;

export class OwnerRemovalConflictError extends Error {}

export function ownerReferenceMatches(
  data: Record<string, unknown>,
  uid: string,
  shopId: string,
): boolean {
  return OWNER_REFERENCE_FIELDS.some((field) =>
    data[field] === uid || data[field] === shopId
  );
}

export function assertOwnerReferenceIsIsolated(
  data: Record<string, unknown>,
  uid: string,
  shopId: string,
): void {
  for (const field of STRONG_OWNER_FIELDS) {
    const value = data[field];
    if (typeof value === "string" && value !== uid && value !== shopId) {
      throw new OwnerRemovalConflictError(
        `An owner record has conflicting ${field} ownership and was not removed.`,
      );
    }
  }
  if (typeof data.shopId === "string" && data.shopId !== shopId) {
    throw new OwnerRemovalConflictError(
      "A matching record references a different Shop ID and was not removed.",
    );
  }
}

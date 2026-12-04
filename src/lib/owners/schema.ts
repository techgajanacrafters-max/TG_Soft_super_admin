import { Timestamp } from "firebase-admin/firestore";

export const OWNER_COLLECTION = "business_owners";
export const OWNER_REMOVAL_JOB_COLLECTION = "owner_removal_jobs";
export const OWNER_STATUSES = ["active", "inactive"] as const;
export type OwnerStatus = (typeof OWNER_STATUSES)[number] | "unknown";

export interface OwnerProfile {
  uid: string;
  shopId: string;
  ownerName: string;
  businessName: string;
  email: string;
  mobileNumber: string;
  address: string;
  logoUrl: string | null;
  createdAt: string;
  accountStatus: OwnerStatus;
  accountStatusUpdatedAt: string | null;
}

export interface OwnerInput {
  ownerName: string;
  businessName: string;
  email: string;
  mobileNumber: string;
  address: string;
}

export type OwnerInputValidation =
  | { valid: true; value: OwnerInput }
  | { valid: false; errors: string[] };

export type OwnerPasswordValidation =
  | { valid: true; password: string }
  | { valid: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateOwnerPassword(value: unknown): OwnerPasswordValidation {
  if (!isRecord(value)) {
    return { valid: false, errors: ["Owner password details are required."] };
  }

  const password = value.password;
  const confirmation = value.confirmPassword;
  const errors: string[] = [];

  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    errors.push("Password must be between 8 and 128 characters.");
  }
  if (typeof confirmation !== "string" || confirmation !== password) {
    errors.push("Password and confirmation must match.");
  }

  return errors.length || typeof password !== "string"
    ? { valid: false, errors }
    : { valid: true, password };
}

function requiredText(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= maximum ? text : null;
}

export function validateOwnerInput(value: unknown): OwnerInputValidation {
  if (!isRecord(value)) {
    return { valid: false, errors: ["Owner details must be an object."] };
  }

  const ownerName = requiredText(value.ownerName, 120);
  const businessName = requiredText(value.businessName, 120);
  const rawEmail = requiredText(value.email, 254);
  const mobileNumber = requiredText(value.mobileNumber, 30);
  const address = typeof value.address === "string" ? value.address.trim() : "";
  const errors: string[] = [];

  if (!ownerName) errors.push("Owner name is required and must be 120 characters or fewer.");
  if (!businessName) errors.push("Business name is required and must be 120 characters or fewer.");
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    errors.push("A valid email address is required.");
  }
  if (!mobileNumber || !/^\+?[0-9 ()-]{7,30}$/.test(mobileNumber)) {
    errors.push("A valid mobile number is required.");
  }
  if (address.length > 500) errors.push("Address must be 500 characters or fewer.");

  if (errors.length || !ownerName || !businessName || !rawEmail || !mobileNumber) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      ownerName,
      businessName,
      email: rawEmail.toLowerCase(),
      mobileNumber,
      address,
    },
  };
}

export function ownerCreatedAt(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  throw new Error("Owner profile has an invalid createdAt value.");
}

export function ownerStatus(value: unknown, authDisabled: boolean | null): OwnerStatus {
  // Firestore is the canonical business-access state used by Security Rules.
  // Auth is a second gate: a disabled Auth user can never be active, and a
  // Firestore-inactive profile must not be shown as active just because Auth
  // was accidentally left enabled.
  if (authDisabled === true || value === "inactive") return "inactive";
  if (value === "active" && authDisabled === false) return "active";
  // Older profiles may predate accountStatus. Rules treat a missing value as
  // active, so keep that legacy behavior only when Auth confirms enabled.
  if (value == null && authDisabled === false) return "active";
  return "unknown";
}

export function toOwnerProfile(
  documentId: string,
  data: FirebaseFirestore.DocumentData,
  authDisabled: boolean | null,
): OwnerProfile {
  const uid = typeof data.uid === "string" && data.uid ? data.uid : documentId;
  const shopId = typeof data.shopId === "string" && data.shopId
    ? data.shopId
    : typeof data.businessId === "string" && data.businessId
      ? data.businessId
      : typeof data.ownerId === "string" && data.ownerId
        ? data.ownerId
        : uid;
  if (uid !== documentId) {
    throw new Error(`Owner profile ${documentId} does not match its Firebase UID.`);
  }
  for (const field of ["ownerName", "businessName", "email", "mobileNumber"] as const) {
    if (typeof data[field] !== "string") {
      throw new Error(`Owner profile ${documentId} is missing ${field}.`);
    }
  }
  return {
    uid,
    shopId,
    ownerName: data.ownerName as string,
    businessName: data.businessName as string,
    email: data.email as string,
    mobileNumber: data.mobileNumber as string,
    address: typeof data.address === "string" ? data.address : "",
    logoUrl: typeof data.logoUrl === "string" ? data.logoUrl : null,
    createdAt: ownerCreatedAt(data.createdAt),
    accountStatus: ownerStatus(data.accountStatus, authDisabled),
    accountStatusUpdatedAt: data.accountStatusUpdatedAt instanceof Timestamp
      ? data.accountStatusUpdatedAt.toDate().toISOString()
      : null,
  };
}

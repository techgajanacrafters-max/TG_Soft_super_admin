export const SUBSCRIPTION_PLAN_COLLECTION = "super_admin_subscription_plans";

export const SUBSCRIPTION_PLAN_IDS = ["plan-1", "plan-2", "plan-3"] as const;

export type SubscriptionPlanId = (typeof SUBSCRIPTION_PLAN_IDS)[number];
export type StorageUnit = "MB" | "GB" | "TB";

export interface StorageLimit {
  value: number;
  unit: StorageUnit;
}

export interface SubscriptionPlanLimits {
  employees: number | null;
  products: number | null;
  monthlyInvoices: number | null;
  storage: StorageLimit | null;
}

export interface SubscriptionPlanSyncState {
  version: number;
  status: "pending" | "running" | "complete" | "needs_review";
  processedSubscriptions: number;
  reviewCount: number;
  reviewOwnerUids: string[];
  updatedAt: string | null;
}

export interface SubscriptionPlanInput {
  id: SubscriptionPlanId;
  name: string;
  description: string;
  priceAmount: number;
  currencyCode: string;
  durationDays: number;
  active: boolean;
  features: string[];
  limits: SubscriptionPlanLimits;
  expectedVersion: number;
}

export interface SubscriptionPlanSlot {
  id: SubscriptionPlanId;
  configured: boolean;
  name: string;
  description: string;
  priceAmount: number | null;
  currencyCode: string;
  durationDays: number | null;
  active: boolean;
  features: string[];
  limits: SubscriptionPlanLimits;
  updatedAt: string | null;
  version: number;
  subscriptionSync: SubscriptionPlanSyncState | null;
}

export type SubscriptionPlanValidation =
  | { valid: true; value: SubscriptionPlanInput }
  | { valid: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isStorageUnit(value: unknown): value is StorageUnit {
  return value === "MB" || value === "GB" || value === "TB";
}

function isSubscriptionPlanId(value: unknown): value is SubscriptionPlanId {
  return typeof value === "string" && SUBSCRIPTION_PLAN_IDS.some((id) => id === value);
}

function isUsageLimit(value: unknown): value is number | null {
  return value === null || isNonNegativeSafeInteger(value);
}

function isSupportedCurrency(value: string): boolean {
  if (!/^[A-Z]{3}$/.test(value)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: value });
    return true;
  } catch {
    return false;
  }
}

export function validateSubscriptionPlan(value: unknown): SubscriptionPlanValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return { valid: false, errors: ["Plan data must be an object."] };

  const id = isSubscriptionPlanId(value.id) ? value.id : null;
  if (!id) {
    errors.push("Plan ID must be one of the three fixed plan slots.");
  }

  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (!name || name.length > 80) errors.push("Plan name is required and must be 80 characters or fewer.");

  const description = typeof value.description === "string" ? value.description.trim() : "";
  if (typeof value.description !== "string" || description.length > 1000) {
    errors.push("Description must be a string of 1000 characters or fewer.");
  }

  const priceAmount = typeof value.priceAmount === "number" &&
    Number.isFinite(value.priceAmount) && value.priceAmount >= 0
    ? value.priceAmount
    : null;
  if (priceAmount === null) {
    errors.push("Price must be a finite non-negative number.");
  }

  const currencyCode = typeof value.currencyCode === "string" ? value.currencyCode.trim().toUpperCase() : "";
  if (!isSupportedCurrency(currencyCode)) errors.push("Currency must be a supported three-letter currency code.");

  const durationDays = isNonNegativeSafeInteger(value.durationDays) && value.durationDays >= 1
    ? value.durationDays
    : null;
  if (durationDays === null) {
    errors.push("Duration must be a positive whole number of days.");
  }

  const active = typeof value.active === "boolean" ? value.active : null;
  if (active === null) errors.push("Plan status must be active or inactive.");

  let features: string[] = [];
  if (!Array.isArray(value.features) || value.features.length > 20) {
    errors.push("Features must contain no more than 20 entries.");
  } else {
    features = value.features.map((feature) => (typeof feature === "string" ? feature.trim() : ""));
    if (features.some((feature) => !feature || feature.length > 160)) {
      errors.push("Each feature must contain 1 to 160 characters.");
    }
  }

  const limitsValue = value.limits;
  let limits: SubscriptionPlanLimits = {
    employees: null,
    products: null,
    monthlyInvoices: null,
    storage: null,
  };
  if (!isRecord(limitsValue)) {
    errors.push("Usage limits must be provided explicitly.");
  } else {
    for (const key of ["employees", "products", "monthlyInvoices"] as const) {
      if (!isUsageLimit(limitsValue[key])) {
        errors.push(`${key} limit must be a non-negative whole number or null for unlimited.`);
      }
    }

    const storageValue = limitsValue.storage;
    let storage: StorageLimit | null = null;
    if (storageValue !== null) {
      if (!isRecord(storageValue) || typeof storageValue.value !== "number" ||
          !Number.isFinite(storageValue.value) || storageValue.value < 0 ||
          !isStorageUnit(storageValue.unit)) {
        errors.push("Storage limit must include a non-negative value and MB, GB, or TB unit, or null for unlimited.");
      } else {
        storage = { value: storageValue.value, unit: storageValue.unit };
      }
    }
    limits = {
      employees: isUsageLimit(limitsValue.employees) ? limitsValue.employees : null,
      products: isUsageLimit(limitsValue.products) ? limitsValue.products : null,
      monthlyInvoices: isUsageLimit(limitsValue.monthlyInvoices) ? limitsValue.monthlyInvoices : null,
      storage,
    };
  }

  const expectedVersion = isNonNegativeSafeInteger(value.expectedVersion) ? value.expectedVersion : null;
  if (expectedVersion === null) {
    errors.push("Expected plan version must be a non-negative whole number.");
  }

  if (errors.length || !id || priceAmount === null || durationDays === null ||
      active === null || expectedVersion === null) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      id,
      name,
      description,
      priceAmount,
      currencyCode,
      durationDays,
      active,
      features,
      limits,
      expectedVersion,
    },
  };
}

export function emptySubscriptionPlan(id: SubscriptionPlanId): SubscriptionPlanSlot {
  return {
    id,
    configured: false,
    name: "",
    description: "",
    priceAmount: null,
    currencyCode: "",
    durationDays: null,
    active: false,
    features: [],
    limits: {
      employees: null,
      products: null,
      monthlyInvoices: null,
      storage: null,
    },
    updatedAt: null,
    version: 0,
    subscriptionSync: null,
  };
}

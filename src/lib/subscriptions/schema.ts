import { Timestamp } from "firebase-admin/firestore";
import {
  SUBSCRIPTION_PLAN_IDS,
  type SubscriptionPlanId,
} from "@/lib/subscription-plans/schema";

export const SUBSCRIPTION_COLLECTION = "subscriptions";
export const SUBSCRIPTION_HISTORY_COLLECTION = "subscription_history";
export const SUBSCRIPTION_STATUSES = [
  "pending",
  "active",
  "expiringSoon",
  "expired",
] as const;

export type StoredSubscriptionStatus = "pending" | "active" | "suspended";
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface SubscriptionPlanSnapshot {
  id: SubscriptionPlanId;
  name: string;
  priceAmount: number;
  currencyCode: string;
  durationDays: number;
  features: string[];
  limits: {
    employees: number | null;
    products: number | null;
    monthlyInvoices: number | null;
    storage: { value: number; unit: "MB" | "GB" | "TB" } | null;
  };
}

export interface SubscriptionRecord {
  ownerUid: string;
  shopId: string;
  planId: SubscriptionPlanId;
  planSnapshot: SubscriptionPlanSnapshot;
  planSnapshotVersion?: number;
  status: StoredSubscriptionStatus;
  startAt: Timestamp | null;
  expiresAt: Timestamp | null;
  renewalAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  updatedByUid: string;
  version: number;
}

export function isSubscriptionPlanId(value: unknown): value is SubscriptionPlanId {
  return typeof value === "string" && SUBSCRIPTION_PLAN_IDS.some((id) => id === value);
}

export function parseDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) return new Date(value);
  return null;
}

export function effectiveSubscriptionStatus(
  status: StoredSubscriptionStatus,
  expiresAt: unknown,
  now: Date,
): SubscriptionStatus {
  if (status === "suspended") return "expired";
  if (status === "active") {
    const expiry = parseDate(expiresAt);
    if (!expiry || expiry.getTime() <= now.getTime()) return "expired";
    if (expiry.getTime() <= now.getTime() + 7 * 86_400_000) return "expiringSoon";
  }
  return status;
}

export function expiryFrom(start: Date, durationDays: number): Date {
  return new Date(start.getTime() + durationDays * 86_400_000);
}

export function calculateRemainingDays(expiresAt: unknown, now: Date = new Date()): number {
  const expiry = parseDate(expiresAt);
  if (!expiry) return 0;
  const diffMs = expiry.getTime() - now.getTime();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / 86_400_000);
}

export function calculateTotalDurationDays(
  startAt: unknown,
  expiresAt: unknown,
): number {
  const start = parseDate(startAt);
  const expiry = parseDate(expiresAt);
  if (!start || !expiry) return 0;
  const diffMs = expiry.getTime() - start.getTime();
  if (diffMs <= 0) return 0;
  return Math.round(diffMs / 86_400_000);
}

export function paymentAttestation(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const reference = value.trim();
  return reference.length >= 3 && reference.length <= 200 ? reference : null;
}

export function isStoredSubscriptionStatus(value: unknown): value is StoredSubscriptionStatus {
  return value === "pending" || value === "active" || value === "suspended";
}

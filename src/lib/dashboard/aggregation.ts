import {
  effectiveSubscriptionStatus,
  isStoredSubscriptionStatus,
  parseDate,
} from "@/lib/subscriptions/schema";
import type {
  DashboardActivity,
  DashboardChart,
  DashboardDataPoint,
  DashboardMetric,
} from "@/types/dashboard";
import type { DashboardDateRange } from "./date-range";

export interface DashboardOwnerRecord {
  uid: string;
  createdAt: unknown;
  accountStatus: unknown;
  authDisabled: boolean | null;
}

export interface DashboardSubscriptionRecord {
  uid: string;
  data: Record<string, unknown>;
}

export interface DashboardHistoryRecord {
  id: string;
  data: Record<string, unknown>;
}

export interface DashboardPaymentRecord {
  id: string;
  amount: number;
  status: string;
  paymentMethod?: string;
  paymentReference?: string;
  transactionReference?: string;
  paymentDate?: unknown;
  createdAt?: unknown;
  ownerUid?: string;
  ownerName?: string;
  businessName?: string;
  shopId?: string;
}

export interface DashboardAggregation {
  ownersAvailable: boolean;
  subscriptionsAvailable: boolean;
  paymentsAvailable?: boolean;
  range: DashboardDateRange;
  owners: DashboardOwnerRecord[];
  subscriptions: DashboardSubscriptionRecord[];
  history: DashboardHistoryRecord[];
  payments?: DashboardPaymentRecord[];
  now: Date;
}

function metric(value: number, note = ""): DashboardMetric {
  return { value, available: true, note };
}

function unavailableMetric(note: string): DashboardMetric {
  return { value: null, available: false, note };
}

function chart(points: DashboardDataPoint[], note = ""): DashboardChart {
  return { available: true, note, points };
}

function unavailableChart(note: string): DashboardChart {
  return { available: false, note, points: [] };
}

function dateBuckets(range: DashboardDateRange): DashboardDataPoint[] {
  const dayCount = Math.ceil(
    (range.toExclusive.getTime() - range.from.getTime()) / 86_400_000,
  );
  const useYears = dayCount > 365 * 10;
  const useMonths = dayCount > 62;
  const points: DashboardDataPoint[] = [];

  if (useYears) {
    const cursor = new Date(range.from);
    cursor.setUTCMonth(0, 1);
    while (cursor < range.toExclusive) {
      const year = cursor.getUTCFullYear();
      points.push({
        bucket: String(year).padStart(4, "0"),
        label: String(year),
        value: 0,
      });
      cursor.setUTCFullYear(year + 1);
    }
    return points;
  }

  if (useMonths) {
    const cursor = new Date(range.from);
    cursor.setUTCDate(1);
    while (cursor < range.toExclusive) {
      const month = cursor.toLocaleString("en", { month: "short", timeZone: "UTC" });
      points.push({
        bucket: cursor.toISOString().slice(0, 7),
        label: dayCount > 365 ? `${month} ${cursor.getUTCFullYear()}` : month,
        value: 0,
      });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    return points;
  }

  const cursor = new Date(range.from);
  while (cursor < range.toExclusive) {
    points.push({
      bucket: cursor.toISOString().slice(0, 10),
      label: `${cursor.getUTCDate()} ${cursor.toLocaleString("en", { month: "short", timeZone: "UTC" })}`,
      value: 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return points;
}

function withinRange(value: Date | null, range: DashboardDateRange): value is Date {
  return Boolean(value && value >= range.from && value < range.toExclusive);
}

function bucketForDate(date: Date, points: DashboardDataPoint[]): string {
  const bucketLength = points[0]?.bucket.length ?? 10;
  if (bucketLength === 4) return String(date.getUTCFullYear()).padStart(4, "0");
  return date.toISOString().slice(0, bucketLength);
}

function dateChart(
  range: DashboardDateRange,
  dates: Date[],
  emptyNote: string,
): DashboardChart {
  const points = dateBuckets(range);
  const counts = new Map(points.map((point) => [point.bucket, 0]));
  for (const date of dates) {
    const bucket = bucketForDate(date, points);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  const populated = points.map((point) => ({
    ...point,
    value: counts.get(point.bucket) ?? 0,
  }));
  return chart(populated, dates.length ? "" : emptyNote);
}

function revenueChart(
  range: DashboardDateRange,
  items: { date: Date; amount: number }[],
  emptyNote: string,
): DashboardChart {
  const points = dateBuckets(range);
  const sums = new Map(points.map((point) => [point.bucket, 0]));
  for (const item of items) {
    const bucket = bucketForDate(item.date, points);
    sums.set(bucket, (sums.get(bucket) ?? 0) + item.amount);
  }
  const populated = points.map((point) => ({
    ...point,
    value: sums.get(point.bucket) ?? 0,
  }));
  return chart(populated, items.length ? "" : emptyNote);
}

function readableAction(action: unknown): string {
  if (typeof action !== "string" || !action.trim()) return "updated";
  return action.replaceAll("_", " ");
}

export function aggregateDashboardData(input: DashboardAggregation) {
  const now = input.now;
  const range = input.range;
  const subscriptionByOwner = new Map(
    input.subscriptions.map((record) => [record.uid, record.data]),
  );
  const parsedSubscriptions = input.subscriptions.map((record) => {
    const data = record.data;
    const status = isStoredSubscriptionStatus(data.status)
      ? effectiveSubscriptionStatus(data.status, data.expiresAt, now)
      : null;
    const expiresAt = parseDate(data.expiresAt);
    const renewalAt = parseDate(data.renewalAt);
    return { ...record, status, expiresAt, renewalAt };
  });
  const parsedSubscriptionByOwner = new Map(
    parsedSubscriptions.map((record) => [record.uid, record]),
  );

  const activeOwners = input.owners.filter((owner) => {
    if (owner.authDisabled !== false ||
        owner.accountStatus === "inactive" ||
        owner.accountStatus === "suspended") return false;
    if (!subscriptionByOwner.has(owner.uid)) return true;
    const subscription = parsedSubscriptionByOwner.get(owner.uid);
    return subscription?.status === "active" || subscription?.status === "expiringSoon";
  }).length;
  const activeSubscriptions = parsedSubscriptions.filter((record) =>
    record.status === "active" || record.status === "expiringSoon",
  );
  const expiredSubscriptions = parsedSubscriptions.filter((record) =>
    record.status === "expired",
  );
  const renewalWindowEnd = now.getTime() + 7 * 86_400_000;
  const upcomingRenewals = parsedSubscriptions.filter((record) =>
    (record.status === "active" || record.status === "expiringSoon") &&
    record.renewalAt !== null &&
    record.renewalAt.getTime() > now.getTime() &&
    record.renewalAt.getTime() <= renewalWindowEnd,
  );

  const registrationDates = input.owners
    .map((owner) => parseDate(owner.createdAt))
    .filter((date): date is Date => withinRange(date, range));
  const registrationActivities: DashboardActivity[] = input.owners
    .map((owner) => parseDate(owner.createdAt))
    .filter((date): date is Date => withinRange(date, range))
    .sort((left, right) => right.getTime() - left.getTime())
    .slice(0, 8)
    .map((date, index) => ({
      id: `owner-registration-${date.toISOString()}-${index}`,
      title: "Business owner registered",
      occurredAt: date.toISOString(),
    }));

  const subscriptionActivities = input.history
    .map((record) => ({
      record,
      date: parseDate(record.data.timestamp),
    }))
    .filter((item): item is { record: DashboardHistoryRecord; date: Date } =>
      withinRange(item.date, range),
    )
    .sort((left, right) => right.date.getTime() - left.date.getTime())
    .slice(0, 8)
    .map(({ record, date }) => ({
      id: record.id,
      title: `Subscription ${readableAction(record.data.action)}`,
      occurredAt: date.toISOString(),
    }));

  const activePlanCounts = new Map<string, { label: string; value: number }>();
  for (const record of activeSubscriptions) {
    const data = record.data;
    const planId = typeof data.planId === "string" ? data.planId : "unknown";
    const planSnapshot = typeof data.planSnapshot === "object" &&
      data.planSnapshot !== null && !Array.isArray(data.planSnapshot)
      ? data.planSnapshot as Record<string, unknown>
      : null;
    const label = typeof planSnapshot?.name === "string" && planSnapshot.name
      ? planSnapshot.name
      : planId;
    const current = activePlanCounts.get(planId);
    activePlanCounts.set(planId, { label, value: (current?.value ?? 0) + 1 });
  }
  const planPoints = [...activePlanCounts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([bucket, item]) => ({ bucket, label: item.label, value: item.value }));

  const expiringDates = parsedSubscriptions
    .filter((record) =>
      record.data.status === "active" &&
      record.expiresAt !== null &&
      record.expiresAt.getTime() > now.getTime() &&
      withinRange(record.expiresAt, range),
    )
    .map((record) => record.expiresAt!);

  const paymentUnavailableNote =
    "Platform payment records have no verified schema. Business sales are not subscription revenue.";
  const subscriptionsUnavailableNote =
    "Subscription status and plan records are unavailable because the subscriptions collection is absent.";

  const paymentsAvailable = Boolean(input.paymentsAvailable);
  const payments = input.payments ?? [];

  // Deduplicate and filter completed, valid payments (do not count failed, pending, or duplicate records)
  const seenPaymentIds = new Set<string>();
  const seenTransactionRefs = new Set<string>();
  const validCompletedPayments: DashboardPaymentRecord[] = [];

  for (const payment of payments) {
    if (payment.status !== "completed") continue;
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    if (seenPaymentIds.has(payment.id)) continue;
    seenPaymentIds.add(payment.id);

    const txnRef = (payment.transactionReference || "").trim();
    if (txnRef && txnRef !== "—" && txnRef !== "-") {
      const dedupeKey = `${payment.ownerUid || ""}:${txnRef.toLowerCase()}`;
      if (seenTransactionRefs.has(dedupeKey)) continue;
      seenTransactionRefs.add(dedupeKey);
    }

    validCompletedPayments.push({ ...payment, amount });
  }

  const allTimeCompletedRevenue = validCompletedPayments.reduce(
    (sum, p) => sum + p.amount,
    0,
  );

  const parsedPaymentRecords = validCompletedPayments
    .map((payment) => ({
      payment,
      date: parseDate(payment.paymentDate) || parseDate(payment.createdAt),
    }))
    .filter((item): item is { payment: DashboardPaymentRecord; date: Date } =>
      Boolean(item.date),
    );

  const rangePaymentRecords = parsedPaymentRecords.filter((item) =>
    withinRange(item.date, range),
  );

  const monthlyRevenueChart = paymentsAvailable
    ? revenueChart(
        range,
        rangePaymentRecords.map((item) => ({
          date: item.date,
          amount: item.payment.amount,
        })),
        "No completed payment collections in this date range.",
      )
    : unavailableChart(paymentUnavailableNote);

  const paymentActivities: DashboardActivity[] = rangePaymentRecords
    .sort((left, right) => right.date.getTime() - left.date.getTime())
    .slice(0, 8)
    .map(({ payment, date }) => ({
      id: `payment-${payment.id}`,
      title: `Payment received: ₹${new Intl.NumberFormat("en-IN").format(payment.amount)} (${payment.paymentReference || payment.id})`,
      occurredAt: date.toISOString(),
    }));

  return {
    stats: {
      totalOwners: input.ownersAvailable
        ? metric(input.owners.length)
        : unavailableMetric("The business_owners collection is not present."),
      activeOwners: input.ownersAvailable
        ? metric(activeOwners, "Owner profile, Firebase Auth, and subscription access state.")
        : unavailableMetric("Owner access data is unavailable because business_owners is absent."),
      expiredOwners: input.subscriptionsAvailable
        ? metric(expiredSubscriptions.length)
        : unavailableMetric(subscriptionsUnavailableNote),
      activeSubscriptions: input.subscriptionsAvailable
        ? metric(activeSubscriptions.length)
        : unavailableMetric(subscriptionsUnavailableNote),
      totalPayments: paymentsAvailable
        ? metric(
            validCompletedPayments.length,
            "Total completed subscription payment transactions.",
          )
        : unavailableMetric(paymentUnavailableNote),
      totalRevenue: paymentsAvailable
        ? metric(
            allTimeCompletedRevenue,
            "Total subscription collections received from business owners.",
          )
        : unavailableMetric(paymentUnavailableNote),
      upcomingRenewals: input.subscriptionsAvailable
        ? metric(upcomingRenewals.length, "Active subscription renewal dates within seven days.")
        : unavailableMetric(subscriptionsUnavailableNote),
    },
    analytics: {
      monthlyRevenue: monthlyRevenueChart,
      planDistribution: input.subscriptionsAvailable
        ? chart(planPoints, planPoints.length ? "" : "No active subscriptions are available.")
        : unavailableChart(subscriptionsUnavailableNote),
      ownerRegistrations: input.ownersAvailable
        ? dateChart(range, registrationDates, "No owner registrations in this date range.")
        : unavailableChart("Owner registration data is unavailable because business_owners is absent."),
      subscriptionExpiryTrends: input.subscriptionsAvailable
        ? dateChart(range, expiringDates, "No active subscription expirations in this date range.")
        : unavailableChart(subscriptionsUnavailableNote),
    },
    activities: {
      ownerRegistrations: registrationActivities,
      subscriptions: subscriptionActivities,
      payments: paymentActivities,
      administration: [],
    },
    dataNotice: paymentsAvailable ? null : paymentUnavailableNote,
  };
}

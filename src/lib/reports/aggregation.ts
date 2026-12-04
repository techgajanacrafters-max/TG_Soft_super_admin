import type {
  InvoiceReportRow,
  OwnerReportRow,
  PaymentMethodBreakdownItem,
  PaymentReportRow,
  PlanBreakdownItem,
  ReportCollectionAvailability,
  ReportDatePreset,
  ReportsPayload,
  RevenueTrendPoint,
  InvoiceTrendPoint,
  StatusBreakdownItem,
  SubscriptionReportRow,
} from "./types";

export interface RawReportOwner {
  uid: string;
  shopId: string;
  ownerName: string;
  businessName: string;
  email: string;
  mobileNumber: string;
  createdAt: Date | null;
  accountStatus: "active" | "inactive" | "unknown";
  authDisabled: boolean | null;
}

export interface RawReportSubscription {
  ownerUid: string;
  shopId: string;
  planId: string;
  planName: string;
  status: "pending" | "active" | "expiringSoon" | "expired";
  startAt: Date | null;
  expiresAt: Date | null;
  renewalAt: Date | null;
  priceAmount: number | null;
  currencyCode: string;
  limits: {
    employees: number | null;
    products: number | null;
    monthlyInvoices: number | null;
  } | null;
}

export interface RawReportInvoice {
  id: string;
  invoiceNumber: string;
  ownerUid: string;
  shopId: string;
  ownerName: string;
  businessName: string;
  customerName: string;
  customerPhone: string;
  date: Date | null;
  createdBy: "owner" | "super_admin";
  paymentMethod: string;
  paymentStatus: string;
  grandTotal: number;
}

export interface RawReportPayment {
  id: string;
  paymentReference: string;
  ownerUid: string;
  shopId: string;
  ownerName: string;
  businessName: string;
  planName: string | null;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentDate: Date | null;
  transactionReference: string;
  status: string;
}

export interface RawUsageCounts {
  employeesByShop: Map<string, number>;
  productsByShop: Map<string, number>;
  attendanceByShop: Map<string, number>;
}

export interface BuildReportsInput {
  now: Date;
  preset: ReportDatePreset;
  from: Date | null;
  to: Date | null;
  ownerUidFilter: string | null;
  collectionsAvailable: ReportCollectionAvailability;
  owners: RawReportOwner[];
  subscriptions: RawReportSubscription[];
  invoices: RawReportInvoice[];
  payments: RawReportPayment[];
  usage: RawUsageCounts;
  storageUsage?: {
    available: boolean;
    totalBytes: number;
    fileCount: number;
    note: string;
  };
}

const VALID_PRESETS: ReportDatePreset[] = ["all", "7d", "30d", "90d", "month", "year", "custom"];

export function isReportDatePreset(value: string): value is ReportDatePreset {
  return VALID_PRESETS.includes(value as ReportDatePreset);
}

export function resolveReportDateRange(
  preset: ReportDatePreset,
  fromParam: string | null,
  toParam: string | null,
  now: Date = new Date(),
): { from: Date | null; to: Date | null } {
  const endOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

  if (preset === "all") {
    return { from: null, to: null };
  }

  if (preset === "7d") {
    const from = new Date(endOfToday.getTime() - 6 * 86_400_000);
    from.setUTCHours(0, 0, 0, 0);
    return { from, to: endOfToday };
  }

  if (preset === "30d") {
    const from = new Date(endOfToday.getTime() - 29 * 86_400_000);
    from.setUTCHours(0, 0, 0, 0);
    return { from, to: endOfToday };
  }

  if (preset === "90d") {
    const from = new Date(endOfToday.getTime() - 89 * 86_400_000);
    from.setUTCHours(0, 0, 0, 0);
    return { from, to: endOfToday };
  }

  if (preset === "month") {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    return { from, to: endOfToday };
  }

  if (preset === "year") {
    const from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
    return { from, to: endOfToday };
  }

  // custom
  let from: Date | null = null;
  let to: Date | null = null;

  if (fromParam) {
    const parsed = new Date(fromParam);
    if (Number.isNaN(parsed.getTime())) {
      throw new RangeError("Invalid 'fromDate' parameter.");
    }
    parsed.setUTCHours(0, 0, 0, 0);
    from = parsed;
  }

  if (toParam) {
    const parsed = new Date(toParam);
    if (Number.isNaN(parsed.getTime())) {
      throw new RangeError("Invalid 'toDate' parameter.");
    }
    parsed.setUTCHours(23, 59, 59, 999);
    to = parsed;
  }

  if (from && to && from.getTime() > to.getTime()) {
    throw new RangeError("'fromDate' cannot be later than 'toDate'.");
  }

  return { from, to };
}

function inDateRange(value: Date | null, from: Date | null, to: Date | null): boolean {
  if (!from && !to) return true;
  if (!value) return false;
  const ms = value.getTime();
  if (from && ms < from.getTime()) return false;
  if (to && ms > to.getTime()) return false;
  return true;
}

function monthBucket(date: Date): { bucket: string; label: string } {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const bucket = `${year}-${String(month + 1).padStart(2, "0")}`;
  const label = new Date(Date.UTC(year, month, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
  return { bucket, label };
}

function dayBucket(date: Date): { bucket: string; label: string } {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const bucket = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const label = new Date(Date.UTC(year, month, day)).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
  return { bucket, label };
}

function formatMethodLabel(method: string): string {
  switch (method.toLowerCase()) {
    case "cash":
      return "Cash";
    case "upi":
      return "UPI";
    case "bank_transfer":
      return "Bank Transfer";
    case "other":
      return "Other";
    default:
      return method || "Other";
  }
}

export function buildReportsPayload(input: BuildReportsInput): ReportsPayload {
  const {
    now,
    preset,
    from,
    to,
    ownerUidFilter,
    collectionsAvailable,
    owners,
    subscriptions,
    invoices,
    payments,
    usage,
  } = input;

  const ownerMap = new Map<string, RawReportOwner>();
  for (const owner of owners) {
    ownerMap.set(owner.uid, owner);
  }

  const subByOwner = new Map<string, RawReportSubscription>();
  for (const sub of subscriptions) {
    subByOwner.set(sub.ownerUid, sub);
  }

  const filteredOwners = ownerUidFilter
    ? owners.filter((o) => o.uid === ownerUidFilter)
    : owners;

  const filteredSubs = ownerUidFilter
    ? subscriptions.filter((s) => s.ownerUid === ownerUidFilter)
    : subscriptions;

  const filteredInvoices = invoices.filter((inv) => {
    if (ownerUidFilter && inv.ownerUid !== ownerUidFilter) return false;
    return inDateRange(inv.date, from, to);
  });

  const filteredPayments = payments.filter((pay) => {
    if (ownerUidFilter && pay.ownerUid !== ownerUidFilter) return false;
    return inDateRange(pay.paymentDate, from, to);
  });

  // Owner stats
  let activeOwners = 0;
  let inactiveOwners = 0;
  let unknownStatusOwners = 0;
  let authDisabledOwners = 0;

  for (const owner of filteredOwners) {
    if (owner.accountStatus === "active") activeOwners += 1;
    else if (owner.accountStatus === "inactive") inactiveOwners += 1;
    else unknownStatusOwners += 1;

    if (owner.authDisabled === true) authDisabledOwners += 1;
  }

  // Subscription stats
  let activeSubscriptions = 0;
  let expiringSoonSubscriptions = 0;
  let expiredSubscriptions = 0;
  let pendingSubscriptions = 0;

  const planBreakdownMap = new Map<string, PlanBreakdownItem>();

  for (const sub of filteredSubs) {
    if (sub.status === "active") activeSubscriptions += 1;
    else if (sub.status === "expiringSoon") expiringSoonSubscriptions += 1;
    else if (sub.status === "expired") expiredSubscriptions += 1;
    else if (sub.status === "pending") pendingSubscriptions += 1;

    const existingPlan = planBreakdownMap.get(sub.planId) ?? {
      planId: sub.planId,
      planName: sub.planName || sub.planId,
      totalCount: 0,
      activeCount: 0,
      expiringSoonCount: 0,
      expiredCount: 0,
      pendingCount: 0,
    };
    existingPlan.totalCount += 1;
    if (sub.status === "active") existingPlan.activeCount += 1;
    else if (sub.status === "expiringSoon") existingPlan.expiringSoonCount += 1;
    else if (sub.status === "expired") existingPlan.expiredCount += 1;
    else if (sub.status === "pending") existingPlan.pendingCount += 1;
    planBreakdownMap.set(sub.planId, existingPlan);
  }

  // Invoice stats & per-owner invoice stats
  let ownerInvoicesCount = 0;
  let adminInvoicesCount = 0;
  let totalInvoiceValue = 0;
  let paidInvoiceValue = 0;
  let pendingInvoiceValue = 0;

  const ownerInvStats = new Map<
    string,
    { total: number; ownerCreated: number; adminCreated: number; billedTotal: number }
  >();

  // Monthly invoices (current UTC month across all invoices for usage comparison)
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const nextMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const monthlyInvByOwner = new Map<string, number>();

  for (const inv of invoices) {
    if (inv.createdBy === "owner" && inv.date) {
      const ms = inv.date.getTime();
      if (ms >= monthStart && ms < nextMonthStart) {
        monthlyInvByOwner.set(inv.ownerUid, (monthlyInvByOwner.get(inv.ownerUid) ?? 0) + 1);
      }
    }
  }

  const useDailyBuckets = Boolean(
    from && to && to.getTime() - from.getTime() <= 45 * 86_400_000,
  );

  const invoiceTrendMap = new Map<string, InvoiceTrendPoint>();

  for (const inv of filteredInvoices) {
    if (inv.createdBy === "super_admin") adminInvoicesCount += 1;
    else ownerInvoicesCount += 1;

    totalInvoiceValue += inv.grandTotal;
    const isPaid = inv.paymentStatus === "completed" || inv.paymentStatus === "paid";
    if (isPaid) paidInvoiceValue += inv.grandTotal;
    else pendingInvoiceValue += inv.grandTotal;

    const prev = ownerInvStats.get(inv.ownerUid) ?? {
      total: 0,
      ownerCreated: 0,
      adminCreated: 0,
      billedTotal: 0,
    };
    prev.total += 1;
    if (inv.createdBy === "super_admin") prev.adminCreated += 1;
    else prev.ownerCreated += 1;
    prev.billedTotal += inv.grandTotal;
    ownerInvStats.set(inv.ownerUid, prev);

    if (inv.date) {
      const b = useDailyBuckets ? dayBucket(inv.date) : monthBucket(inv.date);
      const entry = invoiceTrendMap.get(b.bucket) ?? {
        bucket: b.bucket,
        label: b.label,
        ownerCount: 0,
        adminCount: 0,
        amount: 0,
      };
      if (inv.createdBy === "super_admin") entry.adminCount += 1;
      else entry.ownerCount += 1;
      entry.amount += inv.grandTotal;
      invoiceTrendMap.set(b.bucket, entry);
    }
  }

  // Payment & Revenue stats
  let completedPaymentsCount = 0;
  let pendingPaymentsCount = 0;
  let failedPaymentsCount = 0;
  let totalRevenueCollected = 0;

  const ownerPayStats = new Map<string, { count: number; collected: number }>();
  const methodMap = new Map<string, PaymentMethodBreakdownItem>();
  const revenueTrendMap = new Map<string, RevenueTrendPoint>();

  for (const pay of filteredPayments) {
    if (pay.status === "completed") {
      completedPaymentsCount += 1;
      totalRevenueCollected += pay.amount;

      const mKey = pay.paymentMethod || "other";
      const mEntry = methodMap.get(mKey) ?? {
        method: mKey,
        label: formatMethodLabel(mKey),
        count: 0,
        amount: 0,
      };
      mEntry.count += 1;
      mEntry.amount += pay.amount;
      methodMap.set(mKey, mEntry);

      if (pay.paymentDate) {
        const b = useDailyBuckets ? dayBucket(pay.paymentDate) : monthBucket(pay.paymentDate);
        const rEntry = revenueTrendMap.get(b.bucket) ?? {
          bucket: b.bucket,
          label: b.label,
          amount: 0,
          count: 0,
        };
        rEntry.amount += pay.amount;
        rEntry.count += 1;
        revenueTrendMap.set(b.bucket, rEntry);
      }
    } else if (pay.status === "pending") {
      pendingPaymentsCount += 1;
    } else if (pay.status === "failed") {
      failedPaymentsCount += 1;
    }

    const prev = ownerPayStats.get(pay.ownerUid) ?? { count: 0, collected: 0 };
    prev.count += 1;
    if (pay.status === "completed") prev.collected += pay.amount;
    ownerPayStats.set(pay.ownerUid, prev);
  }

  // Usage totals across filtered owners
  let totalEmployees = 0;
  let totalProducts = 0;
  let totalAttendanceRecords = 0;

  const ownerBreakdowns: OwnerReportRow[] = filteredOwners
    .map((owner): OwnerReportRow => {
      const sub = subByOwner.get(owner.uid);
      const invStats = ownerInvStats.get(owner.uid);
      const payStats = ownerPayStats.get(owner.uid);

      const empCount = collectionsAvailable.employees
        ? (usage.employeesByShop.get(owner.shopId) ?? 0)
        : null;
      const prodCount = collectionsAvailable.products
        ? (usage.productsByShop.get(owner.shopId) ?? 0)
        : null;
      const attCount = collectionsAvailable.attendance
        ? (usage.attendanceByShop.get(owner.shopId) ?? 0)
        : null;

      if (empCount !== null) totalEmployees += empCount;
      if (prodCount !== null) totalProducts += prodCount;
      if (attCount !== null) totalAttendanceRecords += attCount;

      return {
        uid: owner.uid,
        shopId: owner.shopId,
        ownerName: owner.ownerName,
        businessName: owner.businessName,
        email: owner.email,
        mobileNumber: owner.mobileNumber,
        createdAt: owner.createdAt ? owner.createdAt.toISOString() : null,
        accountStatus: owner.accountStatus,
        authDisabled: owner.authDisabled,
        subscriptionStatus: sub ? sub.status : "none",
        planId: sub ? sub.planId : null,
        planName: sub ? sub.planName : null,
        expiresAt: sub?.expiresAt ? sub.expiresAt.toISOString() : null,
        invoiceCount: invStats?.total ?? 0,
        ownerInvoiceCount: invStats?.ownerCreated ?? 0,
        adminInvoiceCount: invStats?.adminCreated ?? 0,
        invoiceBilledTotal: invStats?.billedTotal ?? 0,
        paymentCount: payStats?.count ?? 0,
        paymentCollectedTotal: payStats?.collected ?? 0,
        employeesCount: empCount,
        productsCount: prodCount,
        attendanceCount: attCount,
        monthlyInvoicesCount: collectionsAvailable.invoices
          ? (monthlyInvByOwner.get(owner.uid) ?? 0)
          : null,
        planLimits: sub?.limits ?? null,
      };
    })
    .sort((a, b) => b.paymentCollectedTotal - a.paymentCollectedTotal || b.invoiceBilledTotal - a.invoiceBilledTotal);

  const subscriptionRows: SubscriptionReportRow[] = filteredSubs
    .map((sub) => {
      const owner = ownerMap.get(sub.ownerUid);
      return {
        ownerUid: sub.ownerUid,
        shopId: sub.shopId,
        ownerName: owner?.ownerName ?? "—",
        businessName: owner?.businessName ?? "—",
        planId: sub.planId,
        planName: sub.planName,
        status: sub.status,
        startAt: sub.startAt ? sub.startAt.toISOString() : null,
        expiresAt: sub.expiresAt ? sub.expiresAt.toISOString() : null,
        renewalAt: sub.renewalAt ? sub.renewalAt.toISOString() : null,
        priceAmount: sub.priceAmount,
        currencyCode: sub.currencyCode,
      };
    })
    .sort((a, b) => (b.expiresAt ?? "").localeCompare(a.expiresAt ?? ""));

  const invoiceRows: InvoiceReportRow[] = filteredInvoices
    .map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      ownerUid: inv.ownerUid,
      shopId: inv.shopId,
      ownerName: inv.ownerName,
      businessName: inv.businessName,
      customerName: inv.customerName,
      customerPhone: inv.customerPhone,
      date: inv.date ? inv.date.toISOString() : null,
      createdBy: inv.createdBy,
      paymentMethod: inv.paymentMethod,
      paymentStatus: inv.paymentStatus,
      grandTotal: inv.grandTotal,
    }))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  const paymentRows: PaymentReportRow[] = filteredPayments
    .map((pay) => ({
      id: pay.id,
      paymentReference: pay.paymentReference,
      ownerUid: pay.ownerUid,
      shopId: pay.shopId,
      ownerName: pay.ownerName,
      businessName: pay.businessName,
      planName: pay.planName,
      amount: pay.amount,
      currency: pay.currency,
      paymentMethod: pay.paymentMethod,
      paymentDate: pay.paymentDate ? pay.paymentDate.toISOString() : null,
      transactionReference: pay.transactionReference,
      status: pay.status,
    }))
    .sort((a, b) => (b.paymentDate ?? "").localeCompare(a.paymentDate ?? ""));

  const subscriptionStatusBreakdown: StatusBreakdownItem[] = [
    { status: "active", label: "Active", count: activeSubscriptions },
    { status: "expiringSoon", label: "Expiring Soon", count: expiringSoonSubscriptions },
    { status: "expired", label: "Expired / Suspended", count: expiredSubscriptions },
    { status: "pending", label: "Pending", count: pendingSubscriptions },
  ];

  const accountStatusBreakdown: StatusBreakdownItem[] = [
    { status: "active", label: "Active", count: activeOwners },
    { status: "inactive", label: "Inactive", count: inactiveOwners },
    { status: "unknown", label: "Unknown", count: unknownStatusOwners },
  ];

  return {
    generatedAt: now.toISOString(),
    range: {
      preset,
      from: from ? from.toISOString() : null,
      to: to ? to.toISOString() : null,
    },
    ownerFilter: ownerUidFilter,
    collectionsAvailable,
    summary: {
      totalOwners: collectionsAvailable.owners ? filteredOwners.length : null,
      activeOwners: collectionsAvailable.owners ? activeOwners : null,
      inactiveOwners: collectionsAvailable.owners ? inactiveOwners : null,
      unknownStatusOwners: collectionsAvailable.owners ? unknownStatusOwners : null,
      authDisabledOwners: collectionsAvailable.owners ? authDisabledOwners : null,
      totalSubscriptions: collectionsAvailable.subscriptions ? filteredSubs.length : null,
      activeSubscriptions: collectionsAvailable.subscriptions ? activeSubscriptions : null,
      expiringSoonSubscriptions: collectionsAvailable.subscriptions ? expiringSoonSubscriptions : null,
      expiredSubscriptions: collectionsAvailable.subscriptions ? expiredSubscriptions : null,
      pendingSubscriptions: collectionsAvailable.subscriptions ? pendingSubscriptions : null,
      totalInvoices: collectionsAvailable.invoices ? filteredInvoices.length : null,
      ownerInvoicesCount: collectionsAvailable.invoices ? ownerInvoicesCount : null,
      adminInvoicesCount: collectionsAvailable.invoices ? adminInvoicesCount : null,
      totalInvoiceValue: collectionsAvailable.invoices ? totalInvoiceValue : null,
      paidInvoiceValue: collectionsAvailable.invoices ? paidInvoiceValue : null,
      pendingInvoiceValue: collectionsAvailable.invoices ? pendingInvoiceValue : null,
      totalPaymentsCount: collectionsAvailable.payments ? filteredPayments.length : null,
      completedPaymentsCount: collectionsAvailable.payments ? completedPaymentsCount : null,
      pendingPaymentsCount: collectionsAvailable.payments ? pendingPaymentsCount : null,
      failedPaymentsCount: collectionsAvailable.payments ? failedPaymentsCount : null,
      totalRevenueCollected: collectionsAvailable.payments ? totalRevenueCollected : null,
      totalEmployees: collectionsAvailable.employees ? totalEmployees : null,
      totalProducts: collectionsAvailable.products ? totalProducts : null,
      totalAttendanceRecords: collectionsAvailable.attendance ? totalAttendanceRecords : null,
      storageUsageBytes: input.storageUsage?.available ? input.storageUsage.totalBytes : null,
      storageFileCount: input.storageUsage?.available ? input.storageUsage.fileCount : null,
      storageUsageNote: input.storageUsage?.note ?? "Storage usage metrics are not available.",
    },
    charts: {
      revenueTrend: Array.from(revenueTrendMap.values()).sort((a, b) => a.bucket.localeCompare(b.bucket)),
      invoiceTrend: Array.from(invoiceTrendMap.values()).sort((a, b) => a.bucket.localeCompare(b.bucket)),
      paymentMethodBreakdown: Array.from(methodMap.values()).sort((a, b) => b.amount - a.amount),
      subscriptionStatusBreakdown,
      subscriptionPlanBreakdown: Array.from(planBreakdownMap.values()).sort((a, b) => b.totalCount - a.totalCount),
      accountStatusBreakdown,
    },
    ownerBreakdowns,
    subscriptions: subscriptionRows,
    invoices: invoiceRows,
    payments: paymentRows,
  };
}

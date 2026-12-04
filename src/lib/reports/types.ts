export type ReportCategory =
  | "overview"
  | "owners"
  | "subscriptions"
  | "invoices"
  | "payments"
  | "account_status"
  | "usage";

export type ReportDatePreset =
  | "all"
  | "7d"
  | "30d"
  | "90d"
  | "month"
  | "year"
  | "custom";

export interface ReportCollectionAvailability {
  owners: boolean;
  subscriptions: boolean;
  plans: boolean;
  invoices: boolean;
  payments: boolean;
  employees: boolean;
  products: boolean;
  attendance: boolean;
}

export interface ReportSummary {
  totalOwners: number | null;
  activeOwners: number | null;
  inactiveOwners: number | null;
  unknownStatusOwners: number | null;
  authDisabledOwners: number | null;
  totalSubscriptions: number | null;
  activeSubscriptions: number | null;
  expiringSoonSubscriptions: number | null;
  expiredSubscriptions: number | null;
  pendingSubscriptions: number | null;
  totalInvoices: number | null;
  ownerInvoicesCount: number | null;
  adminInvoicesCount: number | null;
  totalInvoiceValue: number | null;
  paidInvoiceValue: number | null;
  pendingInvoiceValue: number | null;
  totalPaymentsCount: number | null;
  completedPaymentsCount: number | null;
  pendingPaymentsCount: number | null;
  failedPaymentsCount: number | null;
  totalRevenueCollected: number | null;
  totalEmployees: number | null;
  totalProducts: number | null;
  totalAttendanceRecords: number | null;
  storageUsageBytes: number | null;
  storageFileCount: number | null;
  storageUsageNote: string;
}

export interface RevenueTrendPoint {
  bucket: string;
  label: string;
  amount: number;
  count: number;
}

export interface InvoiceTrendPoint {
  bucket: string;
  label: string;
  ownerCount: number;
  adminCount: number;
  amount: number;
}

export interface PaymentMethodBreakdownItem {
  method: string;
  label: string;
  count: number;
  amount: number;
}

export interface StatusBreakdownItem {
  status: string;
  label: string;
  count: number;
}

export interface PlanBreakdownItem {
  planId: string;
  planName: string;
  totalCount: number;
  activeCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  pendingCount: number;
}

export interface OwnerReportRow {
  uid: string;
  shopId: string;
  ownerName: string;
  businessName: string;
  email: string;
  mobileNumber: string;
  createdAt: string | null;
  accountStatus: "active" | "inactive" | "unknown";
  authDisabled: boolean | null;
  subscriptionStatus: "pending" | "active" | "expiringSoon" | "expired" | "none";
  planId: string | null;
  planName: string | null;
  expiresAt: string | null;
  invoiceCount: number;
  ownerInvoiceCount: number;
  adminInvoiceCount: number;
  invoiceBilledTotal: number;
  paymentCount: number;
  paymentCollectedTotal: number;
  employeesCount: number | null;
  productsCount: number | null;
  attendanceCount: number | null;
  monthlyInvoicesCount: number | null;
  planLimits: {
    employees: number | null;
    products: number | null;
    monthlyInvoices: number | null;
  } | null;
}

export interface SubscriptionReportRow {
  ownerUid: string;
  shopId: string;
  ownerName: string;
  businessName: string;
  planId: string;
  planName: string;
  status: "pending" | "active" | "expiringSoon" | "expired";
  startAt: string | null;
  expiresAt: string | null;
  renewalAt: string | null;
  priceAmount: number | null;
  currencyCode: string;
}

export interface InvoiceReportRow {
  id: string;
  invoiceNumber: string;
  ownerUid: string;
  shopId: string;
  ownerName: string;
  businessName: string;
  customerName: string;
  customerPhone: string;
  date: string | null;
  createdBy: "owner" | "super_admin";
  paymentMethod: string;
  paymentStatus: string;
  grandTotal: number;
}

export interface PaymentReportRow {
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
  paymentDate: string | null;
  transactionReference: string;
  status: string;
}

export interface ReportsPayload {
  generatedAt: string;
  range: {
    preset: ReportDatePreset;
    from: string | null;
    to: string | null;
  };
  ownerFilter: string | null;
  collectionsAvailable: ReportCollectionAvailability;
  summary: ReportSummary;
  charts: {
    revenueTrend: RevenueTrendPoint[];
    invoiceTrend: InvoiceTrendPoint[];
    paymentMethodBreakdown: PaymentMethodBreakdownItem[];
    subscriptionStatusBreakdown: StatusBreakdownItem[];
    subscriptionPlanBreakdown: PlanBreakdownItem[];
    accountStatusBreakdown: StatusBreakdownItem[];
  };
  ownerBreakdowns: OwnerReportRow[];
  subscriptions: SubscriptionReportRow[];
  invoices: InvoiceReportRow[];
  payments: PaymentReportRow[];
}

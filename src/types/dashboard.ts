import type { DashboardDateRange } from "@/lib/dashboard/date-range";

export interface DashboardMetric {
  value: number | null;
  available: boolean;
  note: string;
}

export interface DashboardDataPoint {
  bucket: string;
  label: string;
  value: number;
}

export interface DashboardChart {
  available: boolean;
  note: string;
  points: DashboardDataPoint[];
}

export interface DashboardActivity {
  id: string;
  title: string;
  occurredAt: string;
}

export interface DashboardPayload {
  range: Pick<DashboardDateRange, "preset" | "fromDate" | "toDate">;
  stats: {
    totalOwners: DashboardMetric;
    activeOwners: DashboardMetric;
    expiredOwners: DashboardMetric;
    activeSubscriptions: DashboardMetric;
    totalPayments: DashboardMetric;
    totalRevenue: DashboardMetric;
    upcomingRenewals: DashboardMetric;
  };
  analytics: {
    monthlyRevenue: DashboardChart;
    planDistribution: DashboardChart;
    ownerRegistrations: DashboardChart;
    subscriptionExpiryTrends: DashboardChart;
  };
  activities: {
    ownerRegistrations: DashboardActivity[];
    subscriptions: DashboardActivity[];
    payments: DashboardActivity[];
    administration: DashboardActivity[];
  };
  dataNotice: string | null;
}

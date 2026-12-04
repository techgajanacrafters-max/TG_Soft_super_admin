"use client";

import { useEffect, useMemo, useState } from "react";
import { Loading } from "@/components/ui/Loading";
import {
  Activity,
  Banknote,
  CalendarDays,
  Clock3,
  CreditCard,
  LineChart,
  RefreshCw,
  ShieldCheck,
  Users,
  UserRoundPlus,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DASHBOARD_RANGE_PRESETS, type DashboardRangePreset } from "@/lib/dashboard/date-range";
import type {
  DashboardActivity,
  DashboardChart,
  DashboardMetric,
  DashboardPayload,
} from "@/types/dashboard";

const metricCards: Array<{
  key: keyof DashboardPayload["stats"];
  label: string;
  icon: LucideIcon;
  tone: string;
}> = [
  { key: "totalOwners", label: "Total Owners", icon: Users, tone: "blue" },
  { key: "activeOwners", label: "Active Owners", icon: ShieldCheck, tone: "green" },
  { key: "expiredOwners", label: "Expired", icon: Clock3, tone: "rose" },
  { key: "activeSubscriptions", label: "Active Subscriptions", icon: RefreshCw, tone: "violet" },
  { key: "totalPayments", label: "Total Payments", icon: CreditCard, tone: "emerald" },
  { key: "totalRevenue", label: "Total Revenue", icon: Banknote, tone: "cyan" },
  { key: "upcomingRenewals", label: "Upcoming Renewals", icon: CalendarDays, tone: "purple" },
];

const toneStyles: Record<string, { card: string; icon: string }> = {
  blue: { card: "border-blue-100 bg-gradient-to-br from-blue-50 to-white", icon: "bg-blue-600 text-white" },
  green: { card: "border-emerald-100 bg-gradient-to-br from-emerald-50 to-white", icon: "bg-emerald-500 text-white" },
  amber: { card: "border-amber-100 bg-gradient-to-br from-amber-50 to-white", icon: "bg-amber-500 text-white" },
  rose: { card: "border-rose-100 bg-gradient-to-br from-rose-50 to-white", icon: "bg-rose-500 text-white" },
  violet: { card: "border-violet-100 bg-gradient-to-br from-violet-50 to-white", icon: "bg-violet-500 text-white" },
  emerald: { card: "border-teal-100 bg-gradient-to-br from-teal-50 to-white", icon: "bg-teal-500 text-white" },
  cyan: { card: "border-cyan-100 bg-gradient-to-br from-cyan-50 to-white", icon: "bg-cyan-500 text-white" },
  purple: { card: "border-purple-100 bg-gradient-to-br from-purple-50 to-white", icon: "bg-purple-500 text-white" },
};

function formatMetric(metric: DashboardMetric, key: keyof DashboardPayload["stats"]): string {
  if (metric.value === null) return "—";
  if (key === "totalRevenue") {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(metric.value);
  }
  return new Intl.NumberFormat().format(metric.value);
}

function MetricCard({
  label,
  metric,
  icon: Icon,
  metricKey,
  tone,
}: {
  label: string;
  metric: DashboardMetric;
  icon: LucideIcon;
  metricKey: keyof DashboardPayload["stats"];
  tone: string;
}) {
  const styles = toneStyles[tone];

  return (
    <article className={`min-h-[124px] rounded-xl border p-4 shadow-[0_3px_12px_rgba(15,35,70,0.035)] ${styles.card}`}>
      <div className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${styles.icon}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className="min-w-0 text-xs font-semibold text-slate-700">{label}</p>
      </div>
      <p className={`mt-3 text-[26px] font-bold leading-none tracking-tight ${metric.available ? "text-slate-950" : "text-slate-400"}`}>
        {formatMetric(metric, metricKey)}
      </p>
      <p className="mt-2 line-clamp-2 text-[10px] leading-4 text-slate-500">{metric.note}</p>
    </article>
  );
}

function ChartPanel({
  chart,
  title,
  description,
  variant = "bar",
}: {
  chart: DashboardChart;
  title: string;
  description: string;
  variant?: "bar" | "line";
}) {
  const max = Math.max(0, ...chart.points.map((point) => point.value));
  const hasValues = chart.points.some((point) => point.value > 0);

  return (
    <section className="min-h-[228px] rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_3px_14px_rgba(15,35,70,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">{description}</p>
        </div>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <LineChart className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-4 flex min-h-[148px] items-center justify-center rounded-lg bg-slate-50/80 px-3 py-3">
        {!chart.available || !hasValues ? (
          <div className="max-w-[260px] text-center">
            <p className="text-xs font-semibold text-slate-600">
              {chart.available ? "No records in this range" : "Data unavailable"}
            </p>
            <p className="mt-1 text-[10px] leading-4 text-slate-500">{chart.note}</p>
          </div>
        ) : variant === "line" ? (
          <div className="w-full">
            <svg viewBox="0 0 520 150" role="img" aria-label={title} className="h-32 w-full overflow-visible">
              <defs>
                <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#409DAB" stopOpacity=".22" />
                  <stop offset="100%" stopColor="#409DAB" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[30, 65, 100, 135].map((y) => (
                <line key={y} x1="30" x2="510" y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="3 5" />
              ))}
              <polyline
                fill="none"
                stroke="#409DAB"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="3"
                points={chart.points.map((point, index) => {
                  const x = 35 + (index / Math.max(chart.points.length - 1, 1)) * 470;
                  const y = 132 - (point.value / max) * 112;
                  return `${x},${y}`;
                }).join(" ")}
              />
            </svg>
            <div className="flex justify-between text-[9px] text-slate-500">
              <span>{chart.points[0]?.label}</span>
              <span>{chart.points[chart.points.length - 1]?.label}</span>
            </div>
          </div>
        ) : (
          <div className="w-full">
            <div className="flex h-28 items-end gap-1 border-b border-slate-200 px-1">
              {chart.points.map((point) => (
                <div key={point.bucket} className="group relative flex h-full min-w-0 flex-1 items-end">
                  <div
                    className="w-full rounded-t-[3px] bg-gradient-to-t from-blue-600 to-blue-400 transition-colors group-hover:from-blue-700 group-hover:to-blue-500"
                    style={{ height: `${Math.max(3, (point.value / max) * 100)}%` }}
                    title={`${point.label}: ${point.value}`}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[9px] text-slate-500">
              <span>{chart.points[0]?.label}</span>
              <span>{chart.points[chart.points.length - 1]?.label}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function RecentActivities({ payload }: { payload: DashboardPayload }) {
  const items = [
    ...payload.activities.ownerRegistrations.map((item) => ({ ...item, category: "Owner registration" })),
    ...payload.activities.subscriptions.map((item) => ({ ...item, category: "Subscription" })),
    ...payload.activities.payments.map((item) => ({ ...item, category: "Payment" })),
    ...payload.activities.administration.map((item) => ({ ...item, category: "Administration" })),
  ].sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));

  return (
    <section className="min-h-[228px] rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_3px_14px_rgba(15,35,70,0.04)]">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Recent Activities</h2>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">Latest platform events in the selected range</p>
        </div>
        <Activity className="h-4 w-4 text-blue-600" aria-hidden="true" />
      </div>
      {items.length ? (
        <ul className="mt-3 divide-y divide-slate-100">
          {items.slice(0, 5).map((item, index) => (
            <ActivityRow key={`${item.id}-${index}`} item={item} />
          ))}
        </ul>
      ) : (
        <div className="mt-4 flex min-h-[130px] flex-col items-center justify-center rounded-lg bg-slate-50 px-4 text-center">
          <UserRoundPlus className="h-6 w-6 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-slate-600">No activity records available</p>
          <p className="mt-1 max-w-xs text-[10px] leading-4 text-slate-500">
            Platform owner, subscription, payment, and administrative event data has not been populated.
          </p>
        </div>
      )}
    </section>
  );
}

function ActivityRow({ item }: { item: DashboardActivity & { category: string } }) {
  return (
    <li className="flex items-center gap-3 py-2.5 first:pt-1">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-600">
        <Activity className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-semibold text-slate-800">{item.title}</p>
        <p className="text-[10px] text-slate-500">{item.category}</p>
      </div>
      <time className="shrink-0 text-[9px] text-slate-500" dateTime={item.occurredAt}>
        {new Date(item.occurredAt).toLocaleString()}
      </time>
    </li>
  );
}

export function DashboardClient() {
  const [preset, setPreset] = useState<DashboardRangePreset>("month");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [appliedRange, setAppliedRange] = useState<{ preset: DashboardRangePreset; from?: string; to?: string }>({ preset: "month" });
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const query = useMemo(() => {
    const params = new URLSearchParams({ preset: appliedRange.preset });
    if (appliedRange.preset === "custom" && appliedRange.from && appliedRange.to) {
      params.set("from", appliedRange.from);
      params.set("to", appliedRange.to);
    }
    return params.toString();
  }, [appliedRange]);

  useEffect(() => {
    function handleRefresh() {
      setRefreshKey((current) => current + 1);
    }

    window.addEventListener("tgsoft:payment-updated", handleRefresh);
    window.addEventListener("focus", handleRefresh);

    function handleStorage(e: StorageEvent) {
      if (e.key === "tgsoft:last_payment_timestamp") {
        handleRefresh();
      }
    }
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("tgsoft:payment-updated", handleRefresh);
      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/dashboard?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Dashboard could not be loaded.");
        return result as DashboardPayload;
      })
      .then(setData)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(cause instanceof Error ? cause.message : "Dashboard could not be loaded.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, refreshKey]);

  function applyDateFilter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    if (preset === "custom") {
      setAppliedRange({ preset, from: fromDate, to: toDate });
    } else {
      setAppliedRange({ preset });
    }
    setRefreshKey((current) => current + 1);
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6 lg:px-8">
      <form
        onSubmit={applyDateFilter}
        className="mb-5 flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-[0_3px_12px_rgba(15,35,70,0.035)] sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-44">
            <label htmlFor="dashboard-range" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Date range
            </label>
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <select
                id="dashboard-range"
                value={preset}
                onChange={(event) => setPreset(event.target.value as DashboardRangePreset)}
                className="w-full appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-9 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {DASHBOARD_RANGE_PRESETS.map((value) => (
                  <option key={value} value={value}>
                    {value === "custom" ? "Custom date range" : value === "today" ? "Today" : `This ${value}`}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {preset === "custom" && (
            <>
              <div>
                <label htmlFor="dashboard-from" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">From</label>
                <input id="dashboard-from" type="date" required value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 sm:w-auto" />
              </div>
              <div>
                <label htmlFor="dashboard-to" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">To</label>
                <input id="dashboard-to" type="date" required value={toDate} onChange={(event) => setToDate(event.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 sm:w-auto" />
              </div>
            </>
          )}
          <button type="submit" disabled={loading} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60">
            {loading ? <span className="inline-flex items-center gap-2"><Loading label="Updating dashboard" size="compact" />Updating…</span> : "Apply filter"}
          </button>
        </div>
        {data && (
          <p className="text-[10px] text-slate-500 sm:pb-2">
            {data.range.fromDate} — {data.range.toDate} UTC
          </p>
        )}
      </form>

      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {data?.dataNotice && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
          <strong>Data source notice:</strong> {data.dataNotice}
        </div>
      )}

      {loading && !data ? (
        <div className="flex min-h-64 items-center justify-center" aria-busy="true">
          <Loading label="Loading dashboard data" />
        </div>
      ) : data ? (
        <>
          <section aria-label="Dashboard statistics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {metricCards.map((card) => (
              <MetricCard key={card.key} label={card.label} metric={data.stats[card.key]} metricKey={card.key} icon={card.icon} tone={card.tone} />
            ))}
          </section>

          <section aria-label="Dashboard analytics and activity" className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartPanel chart={data.analytics.monthlyRevenue} title="Monthly Revenue" description="Platform subscription payments in the selected range" />
            <ChartPanel chart={data.analytics.planDistribution} title="Subscription Plan Distribution" description="Current subscriptions by configured plan" />
            <RecentActivities payload={data} />
            <ChartPanel chart={data.analytics.subscriptionExpiryTrends} title="Subscription Expiry Trend" description="Renewals and expirations by date" variant="line" />
            <ChartPanel chart={data.analytics.ownerRegistrations} title="Owner Registrations" description="New owner registrations in the selected range" />
          </section>
        </>
      ) : !error ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Dashboard data is unavailable.
        </div>
      ) : null}
    </div>
  );
}

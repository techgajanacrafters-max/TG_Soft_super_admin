"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loading } from "@/components/ui/Loading";
import {
  Activity,
  Banknote,
  BarChart3,
  Calendar,
  CreditCard,
  Download,
  FileText,
  Layers,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import type {
  ReportCategory,
  ReportDatePreset,
  ReportsPayload,
} from "@/lib/reports/types";

const CATEGORY_TABS: Array<{ id: ReportCategory; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "owners", label: "Owners" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "invoices", label: "Invoices" },
  { id: "payments", label: "Payments" },
  { id: "account_status", label: "Account Status" },
  { id: "usage", label: "Usage" },
];

const DATE_PRESETS: Array<{ id: ReportDatePreset; label: string }> = [
  { id: "all", label: "All Time" },
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "month", label: "This Month" },
  { id: "90d", label: "Last 90 Days" },
  { id: "year", label: "This Year" },
  { id: "custom", label: "Custom Range" },
];

function formatCurrency(val: number | null | undefined, currency = "INR"): string {
  if (val === null || val === undefined) return "Unavailable";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
    maximumFractionDigits: 2,
  }).format(val);
}

function formatNumber(val: number | null | undefined): string {
  if (val === null || val === undefined) return "Unavailable";
  return new Intl.NumberFormat("en-IN").format(val);
}

function formatDate(val?: string | null): string {
  if (!val) return "—";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN");
}

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "teal",
  unavailable = false,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "teal" | "blue" | "emerald" | "amber" | "rose" | "slate";
  unavailable?: boolean;
}) {
  const toneMap: Record<string, { border: string; iconBg: string }> = {
    teal: { border: "border-teal-100 bg-gradient-to-br from-teal-50/70 to-white", iconBg: "bg-teal-600 text-white" },
    blue: { border: "border-blue-100 bg-gradient-to-br from-blue-50/70 to-white", iconBg: "bg-blue-600 text-white" },
    emerald: { border: "border-emerald-100 bg-gradient-to-br from-emerald-50/70 to-white", iconBg: "bg-emerald-600 text-white" },
    amber: { border: "border-amber-100 bg-gradient-to-br from-amber-50/70 to-white", iconBg: "bg-amber-500 text-white" },
    rose: { border: "border-rose-100 bg-gradient-to-br from-rose-50/70 to-white", iconBg: "bg-rose-500 text-white" },
    slate: { border: "border-slate-200 bg-gradient-to-br from-slate-50 to-white", iconBg: "bg-slate-600 text-white" },
  };

  const styles = toneMap[tone] || toneMap.teal;

  return (
    <article className={`rounded-xl border p-4 shadow-[0_3px_12px_rgba(15,35,70,0.035)] ${styles.border}`}>
      <div className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${styles.iconBg}`}>
          <Icon className="h-4 w-4" />
        </span>
        <p className="text-xs font-semibold text-slate-700">{title}</p>
      </div>
      <p className={`mt-3 text-2xl font-bold tracking-tight ${unavailable ? "text-slate-400 text-base" : "text-slate-950"}`}>
        {value}
      </p>
      <p className="mt-1.5 text-[11px] leading-4 text-slate-500">{subtitle}</p>
    </article>
  );
}

function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  let cls = "bg-slate-100 text-slate-700";
  if (s === "active" || s === "completed" || s === "paid") {
    cls = "bg-emerald-50 text-emerald-700 border border-emerald-200";
  } else if (s === "expiringsoon" || s === "pending") {
    cls = "bg-amber-50 text-amber-800 border border-amber-200";
  } else if (s === "expired" || s === "inactive" || s === "failed" || s === "suspended") {
    cls = "bg-rose-50 text-rose-700 border border-rose-200";
  }
  const label =
    status === "expiringSoon"
      ? "Expiring Soon"
      : status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${cls}`}>
      {label}
    </span>
  );
}

export function ReportsClient() {
  const [category, setCategory] = useState<ReportCategory>("overview");
  const [preset, setPreset] = useState<ReportDatePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [ownerUid, setOwnerUid] = useState("");
  const [search, setSearch] = useState("");

  const [payload, setPayload] = useState<ReportsPayload | null>(null);
  const [ownerOptions, setOwnerOptions] = useState<Array<{ uid: string; ownerName: string; businessName: string; shopId: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (preset === "custom" && !fromDate && !toDate) return;

    let active = true;
    const params = new URLSearchParams({ preset });
    if (preset === "custom") {
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);
    }
    if (ownerUid) params.set("ownerUid", ownerUid);

    fetch(`/api/admin/reports?${params.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to load reports.");
        }
        return data as ReportsPayload;
      })
      .then((data) => {
        if (!active) return;
        setPayload(data);
        setError(null);
        if (!ownerUid && Array.isArray(data.ownerBreakdowns)) {
          setOwnerOptions(
            data.ownerBreakdowns.map((o) => ({
              uid: o.uid,
              ownerName: o.ownerName,
              businessName: o.businessName,
              shopId: o.shopId,
            })),
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load reports.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [fromDate, ownerUid, preset, refreshTick, toDate]);

  function handleExportCsv() {
    const params = new URLSearchParams({ preset, category, format: "csv" });
    if (preset === "custom") {
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);
    }
    if (ownerUid) params.set("ownerUid", ownerUid);
    window.open(`/api/admin/reports?${params.toString()}`, "_blank", "noopener,noreferrer");
  }

  const q = search.trim().toLowerCase();

  const filteredOwners = useMemo(() => {
    if (!payload) return [];
    if (!q) return payload.ownerBreakdowns;
    return payload.ownerBreakdowns.filter(
      (o) =>
        o.ownerName.toLowerCase().includes(q) ||
        o.businessName.toLowerCase().includes(q) ||
        o.shopId.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        (o.planName ?? "").toLowerCase().includes(q),
    );
  }, [payload, q]);

  const filteredSubscriptions = useMemo(() => {
    if (!payload) return [];
    if (!q) return payload.subscriptions;
    return payload.subscriptions.filter(
      (s) =>
        s.ownerName.toLowerCase().includes(q) ||
        s.businessName.toLowerCase().includes(q) ||
        s.shopId.toLowerCase().includes(q) ||
        s.planName.toLowerCase().includes(q) ||
        s.status.toLowerCase().includes(q),
    );
  }, [payload, q]);

  const filteredInvoices = useMemo(() => {
    if (!payload) return [];
    if (!q) return payload.invoices;
    return payload.invoices.filter(
      (inv) =>
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.ownerName.toLowerCase().includes(q) ||
        inv.businessName.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.toLowerCase().includes(q) ||
        inv.shopId.toLowerCase().includes(q),
    );
  }, [payload, q]);

  const filteredPayments = useMemo(() => {
    if (!payload) return [];
    if (!q) return payload.payments;
    return payload.payments.filter(
      (p) =>
        p.paymentReference.toLowerCase().includes(q) ||
        p.ownerName.toLowerCase().includes(q) ||
        p.businessName.toLowerCase().includes(q) ||
        p.transactionReference.toLowerCase().includes(q) ||
        p.shopId.toLowerCase().includes(q),
    );
  }, [payload, q]);

  const s = payload?.summary;
  const avail = payload?.collectionsAvailable;

  return (
    <div className="mx-auto max-w-[1500px] px-4 pt-4 pb-8 sm:px-6 lg:px-8">
      {/* Category Navigation & Export Row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                category === tab.id
                  ? "bg-teal-700 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-teal-600" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={loading || !payload}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search owner, business, shop ID, invoice or receipt..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
          />
        </div>

        <select
          aria-label="Filter by Business Owner"
          value={ownerUid}
          onChange={(e) => setOwnerUid(e.target.value)}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-teal-500 sm:w-52"
        >
          <option value="">All Business Owners</option>
          {ownerOptions.map((o) => (
            <option key={o.uid} value={o.uid}>
              {o.businessName} ({o.ownerName})
            </option>
          ))}
        </select>

        <select
          aria-label="Date Range Preset"
          value={preset}
          onChange={(e) => setPreset(e.target.value as ReportDatePreset)}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-teal-500 sm:w-40"
        >
          {DATE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        {preset === "custom" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5">
              <span className="text-[11px] font-medium text-slate-500">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="border-none bg-transparent text-xs text-slate-700 outline-none"
              />
            </div>
            <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5">
              <span className="text-[11px] font-medium text-slate-500">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="border-none bg-transparent text-xs text-slate-700 outline-none"
              />
            </div>
          </div>
        )}

        {(search || ownerUid || preset !== "all") && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setOwnerUid("");
              setPreset("all");
              setFromDate("");
              setToDate("");
            }}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex min-h-64 items-center justify-center rounded-xl border border-slate-200 bg-white">
          <Loading label="Generating Firebase reports…" />
        </div>
      ) : !payload || !s || !avail ? null : (
        <div className="space-y-5">
          {/* OVERVIEW */}
          {category === "overview" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  title="Business Owners"
                  value={formatNumber(s.totalOwners)}
                  subtitle={
                    avail.owners
                      ? `${s.activeOwners ?? 0} active · ${s.inactiveOwners ?? 0} inactive`
                      : "business_owners collection unavailable"
                  }
                  icon={Users}
                  tone="blue"
                  unavailable={!avail.owners}
                />
                <StatCard
                  title="Active Subscriptions"
                  value={formatNumber(s.activeSubscriptions)}
                  subtitle={
                    avail.subscriptions
                      ? `${s.expiringSoonSubscriptions ?? 0} expiring soon · ${s.expiredSubscriptions ?? 0} expired`
                      : "subscriptions collection unavailable"
                  }
                  icon={CreditCard}
                  tone="teal"
                  unavailable={!avail.subscriptions}
                />
                <StatCard
                  title="Total Revenue Collected"
                  value={formatCurrency(s.totalRevenueCollected)}
                  subtitle={
                    avail.payments
                      ? `${s.completedPaymentsCount ?? 0} completed payments`
                      : "payments collection unavailable"
                  }
                  icon={Banknote}
                  tone="emerald"
                  unavailable={!avail.payments}
                />
                <StatCard
                  title="Total Invoices"
                  value={formatNumber(s.totalInvoices)}
                  subtitle={
                    avail.invoices
                      ? `Billed: ${formatCurrency(s.totalInvoiceValue)} (${s.ownerInvoicesCount ?? 0} owner · ${s.adminInvoicesCount ?? 0} admin)`
                      : "invoices collection unavailable"
                  }
                  icon={FileText}
                  tone="amber"
                  unavailable={!avail.invoices}
                />
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Revenue Trend Chart */}
                <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Revenue Collection Trend</h2>
                      <p className="text-[11px] text-slate-500">Completed manual subscription payments over time</p>
                    </div>
                    <BarChart3 className="h-4 w-4 text-teal-600" />
                  </div>
                  <div className="mt-4">
                    {!avail.payments ? (
                      <div className="flex h-40 items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-500">
                        Payments collection unavailable
                      </div>
                    ) : payload.charts.revenueTrend.length === 0 ? (
                      <div className="flex h-40 items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-500">
                        No completed payments in this date range
                      </div>
                    ) : (
                      (() => {
                        const pts = payload.charts.revenueTrend;
                        const max = Math.max(1, ...pts.map((p) => p.amount));
                        return (
                          <div>
                            <div className="flex h-36 items-end gap-1.5 border-b border-slate-200 px-1 pt-2">
                              {pts.map((pt) => (
                                <div key={pt.bucket} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                                  <div
                                    className="w-full max-w-[36px] rounded-t-md bg-gradient-to-t from-teal-700 to-teal-400 transition-all group-hover:from-teal-800 group-hover:to-teal-500"
                                    style={{ height: `${Math.max(6, (pt.amount / max) * 100)}%` }}
                                    title={`${pt.label}: ${formatCurrency(pt.amount)} (${pt.count} payments)`}
                                  />
                                </div>
                              ))}
                            </div>
                            <div className="mt-2 flex justify-between text-[10px] text-slate-500">
                              <span>{pts[0]?.label}</span>
                              {pts.length > 2 && <span>{pts[Math.floor(pts.length / 2)]?.label}</span>}
                              <span>{pts[pts.length - 1]?.label}</span>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>
                </section>

                {/* Payment Method & Subscription Breakdown */}
                <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Payment Methods & Subscription Health</h2>
                      <p className="text-[11px] text-slate-500">Distribution of collected revenue and active plans</p>
                    </div>
                    <ReceiptText className="h-4 w-4 text-blue-600" />
                  </div>
                  <div className="mt-4 space-y-3">
                    {!avail.payments ? (
                      <p className="text-xs text-slate-500">Payments data unavailable.</p>
                    ) : payload.charts.paymentMethodBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-500">No completed payments in this range.</p>
                    ) : (
                      payload.charts.paymentMethodBreakdown.map((m) => {
                        const totalRev = Math.max(1, s.totalRevenueCollected ?? 1);
                        const pct = Math.round((m.amount / totalRev) * 100);
                        return (
                          <div key={m.method}>
                            <div className="flex justify-between text-xs">
                              <span className="font-semibold text-slate-700">
                                {m.label} ({m.count})
                              </span>
                              <span className="font-bold text-slate-900">
                                {formatCurrency(m.amount)} ({pct}%)
                              </span>
                            </div>
                            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-teal-600"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}

                    {avail.subscriptions && payload.charts.subscriptionPlanBreakdown.length > 0 && (
                      <div className="border-t border-slate-100 pt-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Subscriptions by Plan
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {payload.charts.subscriptionPlanBreakdown.map((plan) => (
                            <div
                              key={plan.planId}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                            >
                              <span className="font-bold text-slate-800">{plan.planName}:</span>{" "}
                              <span className="font-semibold text-teal-700">{plan.totalCount}</span>{" "}
                              <span className="text-[10px] text-slate-500">({plan.activeCount} active)</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </>
          )}

          {/* OWNERS REPORT */}
          {(category === "overview" || category === "owners") && (
            <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Owner-wise Performance & Summary Report</h3>
                  <p className="text-[11px] text-slate-500">
                    Consolidated view of owner accounts, subscriptions, invoices, and collected payments
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {filteredOwners.length} owners
                </span>
              </div>

              {!avail.owners ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Owner records are unavailable (business_owners collection not found).
                </div>
              ) : filteredOwners.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No business owners match the selected filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[960px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Business / Owner</th>
                        <th className="px-4 py-3 font-semibold">Shop ID</th>
                        <th className="px-4 py-3 font-semibold">Account</th>
                        <th className="px-4 py-3 font-semibold">Plan / Subscription</th>
                        <th className="px-4 py-3 font-semibold text-right">Invoices</th>
                        <th className="px-4 py-3 font-semibold text-right">Billed Value</th>
                        <th className="px-4 py-3 font-semibold text-right">Payments</th>
                        <th className="px-4 py-3 font-semibold text-right">Revenue Collected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOwners.map((o) => (
                        <tr key={o.uid} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <Link
                              href={`/admin/owners/${encodeURIComponent(o.uid)}`}
                              className="font-bold text-slate-900 hover:text-teal-700"
                            >
                              {o.businessName}
                            </Link>
                            <p className="text-[11px] text-slate-500">
                              {o.ownerName} {o.email ? `· ${o.email}` : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{o.shopId}</td>
                          <td className="px-4 py-3">
                            <StatusBadge status={o.accountStatus} />
                          </td>
                          <td className="px-4 py-3">
                            {o.subscriptionStatus === "none" ? (
                              <span className="text-[11px] text-slate-400">No subscription</span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <span className="font-semibold text-slate-800">{o.planName}</span>
                                <div>
                                  <StatusBadge status={o.subscriptionStatus} />
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-800">
                            {avail.invoices ? o.invoiceCount : "Unavailable"}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-800">
                            {avail.invoices ? formatCurrency(o.invoiceBilledTotal) : "Unavailable"}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-800">
                            {avail.payments ? o.paymentCount : "Unavailable"}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-teal-800">
                            {avail.payments ? formatCurrency(o.paymentCollectedTotal) : "Unavailable"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* SUBSCRIPTIONS REPORT */}
          {category === "subscriptions" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  title="Total Subscriptions"
                  value={formatNumber(s.totalSubscriptions)}
                  subtitle="Active + pending + expired"
                  icon={CreditCard}
                  tone="blue"
                  unavailable={!avail.subscriptions}
                />
                <StatCard
                  title="Active"
                  value={formatNumber(s.activeSubscriptions)}
                  subtitle="Currently valid"
                  icon={ShieldCheck}
                  tone="emerald"
                  unavailable={!avail.subscriptions}
                />
                <StatCard
                  title="Expiring Soon"
                  value={formatNumber(s.expiringSoonSubscriptions)}
                  subtitle="Within next 7 days"
                  icon={Calendar}
                  tone="amber"
                  unavailable={!avail.subscriptions}
                />
                <StatCard
                  title="Expired / Suspended"
                  value={formatNumber(s.expiredSubscriptions)}
                  subtitle={`${s.pendingSubscriptions ?? 0} pending`}
                  icon={ShieldAlert}
                  tone="rose"
                  unavailable={!avail.subscriptions}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h3 className="text-sm font-bold text-slate-900">Subscription Records</h3>
                  <span className="text-xs text-slate-500">{filteredSubscriptions.length} records</span>
                </div>
                {!avail.subscriptions ? (
                  <div className="p-6 text-center text-xs text-slate-500">Subscriptions collection unavailable.</div>
                ) : filteredSubscriptions.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No subscription records match the current filters.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[850px] text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Owner / Business</th>
                          <th className="px-4 py-3 font-semibold">Shop ID</th>
                          <th className="px-4 py-3 font-semibold">Plan</th>
                          <th className="px-4 py-3 font-semibold">Price</th>
                          <th className="px-4 py-3 font-semibold">Start Date</th>
                          <th className="px-4 py-3 font-semibold">Expiry Date</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredSubscriptions.map((sub) => (
                          <tr key={sub.ownerUid} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <p className="font-bold text-slate-900">{sub.businessName}</p>
                              <p className="text-[11px] text-slate-500">{sub.ownerName}</p>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{sub.shopId}</td>
                            <td className="px-4 py-3 font-semibold text-slate-800">{sub.planName}</td>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {sub.priceAmount !== null ? formatCurrency(sub.priceAmount, sub.currencyCode) : "—"}
                            </td>
                            <td className="px-4 py-3 text-slate-600">{formatDate(sub.startAt)}</td>
                            <td className="px-4 py-3 text-slate-600">{formatDate(sub.expiresAt)}</td>
                            <td className="px-4 py-3">
                              <StatusBadge status={sub.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {/* INVOICES REPORT */}
          {category === "invoices" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  title="Total Invoices"
                  value={formatNumber(s.totalInvoices)}
                  subtitle={`${s.ownerInvoicesCount ?? 0} owner · ${s.adminInvoicesCount ?? 0} super admin`}
                  icon={FileText}
                  tone="blue"
                  unavailable={!avail.invoices}
                />
                <StatCard
                  title="Total Billed Value"
                  value={formatCurrency(s.totalInvoiceValue)}
                  subtitle="Across filtered invoices"
                  icon={Banknote}
                  tone="teal"
                  unavailable={!avail.invoices}
                />
                <StatCard
                  title="Paid Invoice Value"
                  value={formatCurrency(s.paidInvoiceValue)}
                  subtitle="Completed / paid invoices"
                  icon={ShieldCheck}
                  tone="emerald"
                  unavailable={!avail.invoices}
                />
                <StatCard
                  title="Pending Invoice Value"
                  value={formatCurrency(s.pendingInvoiceValue)}
                  subtitle="Unpaid / pending invoices"
                  icon={ShieldAlert}
                  tone="amber"
                  unavailable={!avail.invoices}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h3 className="text-sm font-bold text-slate-900">Invoice Report Table</h3>
                  <span className="text-xs text-slate-500">{filteredInvoices.length} invoices</span>
                </div>
                {!avail.invoices ? (
                  <div className="p-6 text-center text-xs text-slate-500">Invoices collection unavailable.</div>
                ) : filteredInvoices.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No invoices match the selected filters.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Invoice No</th>
                          <th className="px-4 py-3 font-semibold">Date</th>
                          <th className="px-4 py-3 font-semibold">Business / Owner</th>
                          <th className="px-4 py-3 font-semibold">Customer</th>
                          <th className="px-4 py-3 font-semibold">Creator</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredInvoices.slice(0, 200).map((inv) => (
                          <tr key={inv.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono font-bold text-teal-800">{inv.invoiceNumber}</td>
                            <td className="px-4 py-3 text-slate-600">{formatDate(inv.date)}</td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{inv.businessName}</p>
                              <p className="text-[10px] text-slate-500">{inv.ownerName} · {inv.shopId}</p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-800">{inv.customerName}</p>
                              <p className="font-mono text-[10px] text-slate-500">{inv.customerPhone}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                inv.createdBy === "super_admin"
                                  ? "bg-amber-50 text-amber-800 border border-amber-200"
                                  : "bg-slate-100 text-slate-700"
                              }`}>
                                {inv.createdBy === "super_admin" ? "Admin Created" : "Owner Created"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={inv.paymentStatus} />
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-slate-900">
                              {formatCurrency(inv.grandTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {filteredInvoices.length > 200 && (
                      <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500">
                        Showing first 200 of {filteredInvoices.length} invoices. Export CSV for the complete dataset.
                      </p>
                    )}
                  </div>
                )}
              </section>
            </>
          )}

          {/* PAYMENTS REPORT */}
          {category === "payments" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  title="Total Revenue Collected"
                  value={formatCurrency(s.totalRevenueCollected)}
                  subtitle="From completed payments"
                  icon={Banknote}
                  tone="emerald"
                  unavailable={!avail.payments}
                />
                <StatCard
                  title="Completed Payments"
                  value={formatNumber(s.completedPaymentsCount)}
                  subtitle={`Out of ${s.totalPaymentsCount ?? 0} records`}
                  icon={ShieldCheck}
                  tone="teal"
                  unavailable={!avail.payments}
                />
                <StatCard
                  title="Pending Payments"
                  value={formatNumber(s.pendingPaymentsCount)}
                  subtitle="Awaiting verification"
                  icon={ReceiptText}
                  tone="amber"
                  unavailable={!avail.payments}
                />
                <StatCard
                  title="Failed / Rejected"
                  value={formatNumber(s.failedPaymentsCount)}
                  subtitle="Void or failed records"
                  icon={ShieldAlert}
                  tone="rose"
                  unavailable={!avail.payments}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Payments Report
                  </h3>
                  <span className="text-xs text-slate-500">{filteredPayments.length} transactions</span>
                </div>
                {!avail.payments ? (
                  <div className="p-6 text-center text-xs text-slate-500">Payments collection unavailable.</div>
                ) : filteredPayments.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No payments match the selected filters.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Receipt Ref</th>
                          <th className="px-4 py-3 font-semibold">Payment Date</th>
                          <th className="px-4 py-3 font-semibold">Owner / Business</th>
                          <th className="px-4 py-3 font-semibold">Method</th>
                          <th className="px-4 py-3 font-semibold">Txn / Ref ID</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPayments.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono font-bold text-blue-700">{p.paymentReference}</td>
                            <td className="px-4 py-3 text-slate-600">{formatDate(p.paymentDate)}</td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{p.businessName}</p>
                              <p className="text-[10px] text-slate-500">{p.ownerName} · {p.shopId}</p>
                            </td>
                            <td className="px-4 py-3 capitalize text-slate-700">{p.paymentMethod.replace("_", " ")}</td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{p.transactionReference}</td>
                            <td className="px-4 py-3">
                              <StatusBadge status={p.status} />
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-slate-900">
                              {formatCurrency(p.amount, p.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {/* ACCOUNT STATUS REPORT */}
          {category === "account_status" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  title="Total Owners"
                  value={formatNumber(s.totalOwners)}
                  subtitle="Registered owner profiles"
                  icon={Users}
                  tone="blue"
                  unavailable={!avail.owners}
                />
                <StatCard
                  title="Active Accounts"
                  value={formatNumber(s.activeOwners)}
                  subtitle="Enabled in Firestore / Auth"
                  icon={ShieldCheck}
                  tone="emerald"
                  unavailable={!avail.owners}
                />
                <StatCard
                  title="Inactive / Disabled"
                  value={formatNumber(s.inactiveOwners)}
                  subtitle={`${s.authDisabledOwners ?? 0} disabled in Firebase Auth`}
                  icon={ShieldAlert}
                  tone="rose"
                  unavailable={!avail.owners}
                />
                <StatCard
                  title="Unknown Status"
                  value={formatNumber(s.unknownStatusOwners)}
                  subtitle="Missing explicit status field"
                  icon={Activity}
                  tone="amber"
                  unavailable={!avail.owners}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h3 className="text-sm font-bold text-slate-900">Owner Account Status Directory</h3>
                  <span className="text-xs text-slate-500">{filteredOwners.length} accounts</span>
                </div>
                {!avail.owners ? (
                  <div className="p-6 text-center text-xs text-slate-500">Owners collection unavailable.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[850px] text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Owner / Business</th>
                          <th className="px-4 py-3 font-semibold">Shop ID</th>
                          <th className="px-4 py-3 font-semibold">Email</th>
                          <th className="px-4 py-3 font-semibold">Account Status</th>
                          <th className="px-4 py-3 font-semibold">Firebase Auth</th>
                          <th className="px-4 py-3 font-semibold">Subscription</th>
                          <th className="px-4 py-3 font-semibold">Created</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredOwners.map((o) => (
                          <tr key={o.uid} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <p className="font-bold text-slate-900">{o.businessName}</p>
                              <p className="text-[11px] text-slate-500">{o.ownerName}</p>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{o.shopId}</td>
                            <td className="px-4 py-3 text-slate-600">{o.email || "—"}</td>
                            <td className="px-4 py-3">
                              <StatusBadge status={o.accountStatus} />
                            </td>
                            <td className="px-4 py-3">
                              {o.authDisabled === null ? (
                                <span className="text-slate-400">Unavailable</span>
                              ) : o.authDisabled ? (
                                <span className="font-semibold text-rose-700">Disabled</span>
                              ) : (
                                <span className="font-semibold text-emerald-700">Enabled</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={o.subscriptionStatus} />
                            </td>
                            <td className="px-4 py-3 text-slate-600">{formatDate(o.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {/* USAGE REPORT */}
          {category === "usage" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <StatCard
                  title="Total Employees"
                  value={formatNumber(s.totalEmployees)}
                  subtitle={avail.employees ? "Across employees collection" : "employees collection not present"}
                  icon={Users}
                  tone="blue"
                  unavailable={!avail.employees}
                />
                <StatCard
                  title="Total Products"
                  value={formatNumber(s.totalProducts)}
                  subtitle={avail.products ? "Across products collection" : "products collection not present"}
                  icon={Layers}
                  tone="teal"
                  unavailable={!avail.products}
                />
                <StatCard
                  title="Attendance Records"
                  value={formatNumber(s.totalAttendanceRecords)}
                  subtitle={avail.attendance ? "Across attendance_records" : "attendance_records collection not present"}
                  icon={Activity}
                  tone="emerald"
                  unavailable={!avail.attendance}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Owner-wise Resource Usage vs Plan Limits</h3>
                    <p className="text-[11px] text-slate-500">
                      Actual Firestore counts compared with assigned subscription plan limits
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">{filteredOwners.length} owners</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Business / Owner</th>
                        <th className="px-4 py-3 font-semibold">Plan</th>
                        <th className="px-4 py-3 font-semibold text-right">Employees (Limit)</th>
                        <th className="px-4 py-3 font-semibold text-right">Products (Limit)</th>
                        <th className="px-4 py-3 font-semibold text-right">This Month Invoices (Limit)</th>
                        <th className="px-4 py-3 font-semibold text-right">Attendance Records</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOwners.map((o) => (
                        <tr key={o.uid} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{o.businessName}</p>
                            <p className="text-[10px] text-slate-500">{o.ownerName} · {o.shopId}</p>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">{o.planName ?? "—"}</td>
                          <td className="px-4 py-3 text-right">
                            {o.employeesCount === null ? (
                              <span className="text-slate-400">Unavailable</span>
                            ) : (
                              <span className="font-semibold text-slate-800">
                                {o.employeesCount}{" "}
                                <span className="text-[10px] text-slate-500">
                                  / {o.planLimits?.employees ?? "∞"}
                                </span>
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {o.productsCount === null ? (
                              <span className="text-slate-400">Unavailable</span>
                            ) : (
                              <span className="font-semibold text-slate-800">
                                {o.productsCount}{" "}
                                <span className="text-[10px] text-slate-500">
                                  / {o.planLimits?.products ?? "∞"}
                                </span>
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {o.monthlyInvoicesCount === null ? (
                              <span className="text-slate-400">Unavailable</span>
                            ) : (
                              <span className="font-semibold text-slate-800">
                                {o.monthlyInvoicesCount}{" "}
                                <span className="text-[10px] text-slate-500">
                                  / {o.planLimits?.monthlyInvoices ?? "∞"}
                                </span>
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-800">
                            {o.attendanceCount === null ? (
                              <span className="text-slate-400">Unavailable</span>
                            ) : (
                              o.attendanceCount
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}

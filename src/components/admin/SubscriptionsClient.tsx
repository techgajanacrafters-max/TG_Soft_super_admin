"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loading } from "@/components/ui/Loading";
import Link from "next/link";
import { CreditCard, Search, ShieldCheck } from "lucide-react";
import type { SubscriptionPlanSlot } from "@/lib/subscription-plans/schema";

type SubscriptionAction = "activate" | "renew" | "changePlan" | "extendExpiry";
type SubscriptionState = "pending" | "active" | "expiringSoon" | "expired";

interface SubscriptionRow {
  ownerUid: string;
  ownerName: string;
  businessName: string;
  email: string;
  shopId: string;
  planId: string;
  planName: string;
  status: SubscriptionState;
  startAt: string | null;
  expiresAt: string | null;
  renewalAt: string | null;
  version: number;
}

interface SubscriptionListResult {
  subscriptions: SubscriptionRow[];
  total: number;
  page: number;
  pageSize: number;
}

interface ActionDraft {
  action: SubscriptionAction;
  subscription: SubscriptionRow;
}

const stateLabels: Record<SubscriptionState, string> = {
  pending: "Pending",
  active: "Active",
  expiringSoon: "Expiring Soon",
  expired: "Expired",
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

function statusStyle(status: SubscriptionState): string {
  if (status === "active" || status === "expiringSoon") return "bg-emerald-50 text-emerald-700";
  if (status === "expired") return "bg-rose-50 text-rose-700";
  return "bg-amber-50 text-amber-800";
}

export function SubscriptionsClient() {
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanSlot[]>([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [planId, setPlanId] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionDraft, setActionDraft] = useState<ActionDraft | null>(null);

  const activePlans = useMemo(() => plans.filter((plan) => plan.configured && plan.active), [plans]);

  const loadPlans = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/admin/subscription-plans", { cache: "no-store", signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Subscription plans could not be loaded.");
    setPlans((result as { plans: SubscriptionPlanSlot[] }).plans);
  }, []);

  const loadSubscriptions = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "20",
      q: query,
      status,
      planId,
    });
    try {
      const response = await fetch(`/api/admin/subscriptions?${params}`, { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Subscription records could not be loaded.");
      const data = result as SubscriptionListResult;
      setSubscriptions(data.subscriptions);
      setTotal(data.total);
    } catch (cause) {
      if (!signal?.aborted) {
        setSubscriptions([]);
        setError(cause instanceof Error ? cause.message : "Subscription records could not be loaded.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [page, planId, query, status]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void loadSubscriptions(controller.signal);
    });
    return () => controller.abort();
  }, [loadSubscriptions]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void loadPlans(controller.signal).catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Subscription plans could not be loaded.");
      });
    });
    return () => controller.abort();
  }, [loadPlans]);

  function applySearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQuery(search.trim());
  }

  function openAction(action: SubscriptionAction, subscription: SubscriptionRow) {
    setError(null);
    setNotice(null);
    setActionDraft({ action, subscription });
  }

  async function submitAction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!actionDraft) return;
    const form = new FormData(event.currentTarget);
    const subscription = actionDraft.subscription;
    const body: Record<string, unknown> = {
      action: actionDraft.action,
      expectedVersion: subscription.version,
      ownerUid: subscription.ownerUid,
    };
    if (actionDraft.action === "changePlan") body.planId = form.get("planId");
    if (actionDraft.action === "extendExpiry") body.days = Number(form.get("days"));
    if (["activate", "renew", "changePlan", "extendExpiry"].includes(actionDraft.action)) {
      body.paymentReference = form.get("paymentReference");
      body.paymentVerified = form.get("paymentVerified") === "on";
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/subscriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Subscription operation could not be completed.");
      setActionDraft(null);
      setNotice(actionDraft.action === "activate"
        ? "Subscription activated."
        : "Subscription updated and history recorded.");
      await loadSubscriptions();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Subscription operation could not be completed.");
    } finally {
      setSaving(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="mx-auto max-w-[1500px] px-4 pt-4 pb-5 sm:px-6 lg:px-8">
      <form onSubmit={applySearch} className="mb-4 grid gap-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm sm:grid-cols-[minmax(220px,1fr)_180px_180px_auto]">
        <label className="relative"><span className="sr-only">Search subscriptions</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Owner, business, email or Shop ID" className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-xs" /></label>
        <label><span className="sr-only">Filter by subscription status</span><select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"><option value="all">All statuses</option>{Object.entries(stateLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label><span className="sr-only">Filter by plan</span><select value={planId} onChange={(event) => { setPage(1); setPlanId(event.target.value); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"><option value="">All plans</option>{plans.filter((plan) => plan.configured).map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
        <button type="submit" className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-800">Search</button>
      </form>

      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</div>}
      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-bold text-slate-800">Subscription directory</h3><span className="text-[11px] text-slate-500">{total.toLocaleString()} subscriptions</span></div>
        {loading ? <div className="flex min-h-56 items-center justify-center" aria-busy="true"><Loading label="Loading subscriptions" /></div> : subscriptions.length ? (
          <>
            <div className="hidden overflow-x-auto lg:block"><table className="w-full min-w-[1050px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>{["Owner", "Shop ID", "Plan", "Start date", "Expiry date", "Renewal date", "Status", "Actions"].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{subscriptions.map((subscription) => <tr key={subscription.ownerUid} className="hover:bg-slate-50/60"><td className="px-4 py-3"><Link href={`/admin/owners/${encodeURIComponent(subscription.ownerUid)}`} className="font-semibold text-blue-700 hover:text-blue-900">{subscription.ownerName}</Link><p className="mt-0.5 text-[10px] text-slate-500">{subscription.businessName}</p></td><td className="px-4 py-3 font-mono text-[10px] text-slate-600">{subscription.shopId}</td><td className="px-4 py-3 font-medium text-slate-700">{subscription.planName}</td><td className="px-4 py-3 text-slate-600">{formatDate(subscription.startAt)}</td><td className="px-4 py-3 text-slate-600">{formatDate(subscription.expiresAt)}</td><td className="px-4 py-3 text-slate-600">{formatDate(subscription.renewalAt)}</td><td className="px-4 py-3"><StatusBadge status={subscription.status} /></td><td className="px-4 py-3"><ActionButtons subscription={subscription} onAction={openAction} /></td></tr>)}</tbody></table></div>
            <ul className="divide-y divide-slate-100 lg:hidden">{subscriptions.map((subscription) => <li key={subscription.ownerUid} className="space-y-2 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><Link href={`/admin/owners/${encodeURIComponent(subscription.ownerUid)}`} className="font-semibold text-blue-700">{subscription.ownerName}</Link><p className="text-xs text-slate-500">{subscription.businessName}</p></div><StatusBadge status={subscription.status} /></div><p className="break-all font-mono text-[10px] text-slate-500">Shop ID: {subscription.shopId}</p><p className="text-[11px] text-slate-600">{subscription.planName} · Expires {formatDate(subscription.expiresAt)}</p><ActionButtons subscription={subscription} onAction={openAction} /></li>)}</ul>
          </>
        ) : <div className="flex min-h-56 flex-col items-center justify-center px-6 text-center"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600"><CreditCard className="h-5 w-5" aria-hidden="true" /></span><p className="mt-3 text-sm font-semibold text-slate-800">{query || status !== "all" || planId ? "No subscriptions match these filters" : "No subscriptions found"}</p><p className="mt-1 max-w-md text-xs leading-5 text-slate-500">{query || status !== "all" || planId ? "Adjust the search or filters to see other subscriptions." : "New owners receive their initial plan during the Create Owner workflow."}</p>{!query && status === "all" && !planId && <Link href="/admin/owners/new" className="mt-3 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">Create Owner with a plan</Link>}</div>}
        {!loading && total > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3"><p className="text-[11px] text-slate-500">Page {page} of {pageCount}</p><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-40">Previous</button><button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-40">Next</button></div></div>}
      </section>

      {actionDraft && <ActionDialog draft={actionDraft} plans={activePlans} saving={saving} onClose={() => !saving && setActionDraft(null)} onSubmit={submitAction} />}
    </div>
  );
}

function ActionButtons({ subscription, onAction }: { subscription: SubscriptionRow; onAction: (action: SubscriptionAction, subscription: SubscriptionRow) => void }) {
  const actions: SubscriptionAction[] = subscription.status === "pending"
    ? ["activate"]
    : subscription.status === "active" || subscription.status === "expiringSoon"
      ? ["renew", "changePlan", "extendExpiry"]
      : subscription.status === "expired"
        ? ["renew", "extendExpiry"]
        : [];
  return <div className="flex flex-wrap gap-1.5">{actions.map((action) => <button key={action} type="button" onClick={() => onAction(action, subscription)} className="rounded-md border border-blue-100 bg-blue-50 px-2 py-1.5 text-[10px] font-semibold text-blue-800 hover:bg-blue-100">{action === "changePlan" ? "Change plan" : action === "extendExpiry" ? "Extend" : action[0].toUpperCase() + action.slice(1)}</button>)}</div>;
}

function ActionDialog({
  draft,
  plans,
  saving,
  onClose,
  onSubmit,
}: {
  draft: ActionDraft;
  plans: SubscriptionPlanSlot[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  const needsPayment = ["activate", "renew", "changePlan", "extendExpiry"].includes(draft.action);
  const title = ({
    activate: "Activate subscription",
    renew: "Renew subscription",
    changePlan: "Change subscription plan",
    extendExpiry: "Extend expiry date",
  } satisfies Record<SubscriptionAction, string>)[draft.action];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="subscription-action-title" className="max-h-[90svh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <h3 id="subscription-action-title" className="text-lg font-bold text-slate-900">{title}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">{draft.subscription.ownerName} · {draft.subscription.planName}</p>
        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          {draft.action === "changePlan" && <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Plan</span><select name="planId" required defaultValue={draft.subscription.planId} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Choose an active plan</option>{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} — {plan.currencyCode} {plan.priceAmount} / {plan.durationDays} days</option>)}</select></label>}
          {draft.action === "extendExpiry" && (
            <div className="space-y-1">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Additional extension</span>
                <input
                  name="days"
                  type="hidden"
                  value="30"
                />
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                  Extends subscription by exactly <strong>30 calendar days</strong>.
                </div>
              </label>
            </div>
          )}
          {needsPayment && <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <div className="flex items-start gap-2 text-xs leading-5 text-amber-950"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><p>Payment is not integrated with this project. Verify payment externally before proceeding; this records your attestation and reference, not processor confirmation.</p></div>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Payment reference</span><input name="paymentReference" minLength={3} maxLength={200} required className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" placeholder="Transaction or receipt reference" /></label>
            <label className="flex items-start gap-2 text-xs leading-5 text-slate-700"><input name="paymentVerified" type="checkbox" required className="mt-1" /><span>I verified this payment and authorize this subscription change.</span></label>
          </div>}
          <div className="flex justify-end gap-2 pt-2"><button type="button" disabled={saving} onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{saving && <Loading label="Saving subscription" size="compact" />}{saving ? "Saving…" : "Confirm"}</button></div>
        </form>
      </section>
    </div>
  );
}

function StatusBadge({ status }: { status: SubscriptionState }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyle(status)}`}>{stateLabels[status]}</span>;
}

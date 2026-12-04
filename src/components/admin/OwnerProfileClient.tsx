"use client";

import { useCallback, useEffect, useState } from "react";
import { Loading } from "@/components/ui/Loading";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, CalendarDays, Clock3, CreditCard, Mail, Pencil, ShieldCheck, Trash2, UserRound, Users } from "lucide-react";
import { sendPasswordResetEmail } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";
import type { OwnerProfile } from "@/lib/owners/schema";

interface OwnerSubscription {
  planId: string;
  planSnapshot?: {
    name?: string;
    priceAmount?: number;
    currencyCode?: string;
    durationDays?: number;
    limits?: {
      employees?: number | null;
      products?: number | null;
      monthlyInvoices?: number | null;
    };
  };
  status: string;
  startAt: string | null;
  expiresAt: string | null;
  renewalAt: string | null;
  remainingDays?: number;
  totalDurationDays?: number;
  version: number;
}

interface OwnerOverview {
  employees: number;
  customers: number;
  products: number;
  invoices: number;
  monthlyInvoices: number;
  customerCountNote: string;
  lastActivity: string | null;
}

interface HistoryRecord {
  previousPlanId: string | null;
  newPlanId: string;
  previousExpiryDate: string | null;
  newExpiryDate: string | null;
  previousStatus: string | null;
  newStatus: string;
  action: string;
  paymentReference: string | null;
  adminUid: string;
  adminEmail: string | null;
  timestamp: string;
}

interface OwnerPaymentRecord {
  id: string;
  paymentReference: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentDate: string | null;
  transactionReference: string;
  notes: string;
  status: string;
  receivedByEmail: string | null;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function formatPlanPrice(plan?: OwnerSubscription["planSnapshot"]): string {
  if (!plan || typeof plan.priceAmount !== "number" || !plan.currencyCode) return "—";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: plan.currencyCode,
    maximumFractionDigits: 2,
  }).format(plan.priceAmount);
}

function formatUsage(count: number, limit: number | null | undefined): string {
  if (limit === undefined) return `${count.toLocaleString()} / No plan`;
  return limit === null
    ? `${count.toLocaleString()} / Unlimited`
    : `${count.toLocaleString()} / ${limit.toLocaleString()}`;
}

export function OwnerProfileClient({ uid }: { uid: string }) {
  const router = useRouter();
  const [owner, setOwner] = useState<OwnerProfile | null>(null);
  const [subscription, setSubscription] = useState<OwnerSubscription | null>(null);
  const [subscriptionError, setSubscriptionError] = useState(false);
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [payments, setPayments] = useState<OwnerPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [removeUidConfirmation, setRemoveUidConfirmation] = useState("");
  const [removeTextConfirmation, setRemoveTextConfirmation] = useState("");
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    const responses = await Promise.allSettled([
      fetch(`/api/admin/owners/${encodeURIComponent(uid)}`, { cache: "no-store", signal }),
      fetch(`/api/admin/owners/${encodeURIComponent(uid)}/overview`, { cache: "no-store", signal }),
      fetch(`/api/admin/subscriptions/${encodeURIComponent(uid)}`, { cache: "no-store", signal }),
    ]);
    try {
      const ownerResponse = responses[0];
      if (ownerResponse.status !== "fulfilled") throw ownerResponse.reason;
      const ownerResult = await ownerResponse.value.json();
      if (!ownerResponse.value.ok) throw new Error(ownerResult.error || "Owner profile could not be loaded.");
      setOwner(ownerResult.owner as OwnerProfile);
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Owner profile could not be loaded.");
    }

    const overviewResponse = responses[1];
    if (overviewResponse.status === "fulfilled" && overviewResponse.value.ok) {
      setOverview(await overviewResponse.value.json() as OwnerOverview);
    } else if (overviewResponse.status === "rejected" ||
        (overviewResponse.status === "fulfilled" && !overviewResponse.value.ok)) {
      if (!signal?.aborted) setNotice("Business overview could not be loaded.");
    }

    const historyResponse = responses[2];
    if (historyResponse.status === "fulfilled" && historyResponse.value.ok) {
      const result = await historyResponse.value.json();
      setSubscription(result.subscription as OwnerSubscription | null);
      setSubscriptionError(false);
      setHistory(result.history as HistoryRecord[]);
      setPayments((result.payments as OwnerPaymentRecord[]) || []);
    } else if (historyResponse.status === "rejected" ||
        (historyResponse.status === "fulfilled" && !historyResponse.value.ok)) {
      setSubscriptionError(true);
      if (!signal?.aborted) setNotice("Subscription history could not be loaded.");
    }
    if (!signal?.aborted) setLoading(false);
  }, [uid]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load]);

  async function saveOwner(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/owners/${encodeURIComponent(uid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerName: form.get("ownerName"),
          businessName: form.get("businessName"),
          email: form.get("email"),
          mobileNumber: form.get("mobileNumber"),
          address: form.get("address"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Owner profile could not be updated.");
      setOwner(result.owner as OwnerProfile);
      setEditing(false);
      setNotice("Owner details updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner profile could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(action: "activate" | "deactivate") {
    const messages = {
      activate: "Activate this owner account? A current, unexpired subscription is required.",
      deactivate: "Deactivate this owner account? The owner will no longer be able to sign in.",
    };
    if (!window.confirm(messages[action])) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/owners/${encodeURIComponent(uid)}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Owner status could not be updated.");
      setOwner(result.owner as OwnerProfile);
      setNotice("Owner account status updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner status could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  function openRemoveDialog() {
    setRemoveUidConfirmation("");
    setRemoveTextConfirmation("");
    setError(null);
    setNotice(null);
    setRemoveDialogOpen(true);
  }

  async function confirmOwnerRemoval(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || removeUidConfirmation !== uid || removeTextConfirmation !== "REMOVE") return;
    const startedAt = performance.now();
    setRemoving(true);
    try {
      const response = await fetch(`/api/admin/owners/${encodeURIComponent(uid)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmed: true,
          confirmation: `REMOVE ${uid}`,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Owner could not be permanently removed.");
      if (result.deleted !== true || result.permanentDeletion !== true) {
        throw new Error("The server did not confirm permanent owner deletion.");
      }

      const remainingVisibleTime = Math.max(0, 5000 - (performance.now() - startedAt));
      if (remainingVisibleTime > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, remainingVisibleTime));
      }
      router.replace("/admin/owners?ownerRemoved=1");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner could not be permanently removed.");
      setRemoveDialogOpen(false);
      setRemoving(false);
    }
  }

  async function sendResetEmail() {
    if (!owner || owner.accountStatus !== "active") return;
    const auth = getFirebaseAuth();
    if (!auth) {
      setError("Firebase Web Auth is not configured.");
      return;
    }
    setResetBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(auth, owner.email);
      setNotice("Password reset email sent at the Super Admin's request. The application does not store passwords.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Password setup email could not be sent.");
    } finally {
      setResetBusy(false);
    }
  }

  if (loading && !owner) {
    return <div className="mx-auto flex min-h-64 max-w-5xl items-center justify-center px-4 py-8 sm:px-6" aria-busy="true"><Loading label="Loading owner profile" /></div>;
  }
  if (!owner) {
    return <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><Link href="/admin/owners" className="text-xs font-semibold text-blue-700">Back to owners</Link><p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error ?? "Owner profile could not be loaded."}</p><button type="button" onClick={() => void load()} className="mt-3 text-xs font-semibold text-blue-700 underline">Retry</button></div>;
  }

  const activeAccess = owner.accountStatus === "active";
  const actions = owner.accountStatus === "active"
    ? [{ label: "Deactivate", action: "deactivate" as const }]
    : owner.accountStatus === "inactive"
        ? [{ label: "Activate", action: "activate" as const }]
        : [];

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 lg:px-8">
      <Link href="/admin/owners" className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:text-blue-900"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to owners</Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><UserRound className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0"><h2 className="truncate text-lg font-bold text-slate-900">{owner.ownerName}</h2><p className="truncate text-xs text-slate-500">{owner.businessName}</p></div>
          <StatusBadge status={owner.accountStatus} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setEditing((value) => !value); setError(null); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />{editing ? "Cancel edit" : "Edit details"}</button>
          {actions.map(({ label, action }) => <button key={action} type="button" disabled={saving} onClick={() => void updateStatus(action)} className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 ${action === "deactivate" ? "border border-rose-200 text-rose-700 hover:bg-rose-50" : "bg-blue-600 text-white hover:bg-blue-700"}`}>{label}</button>)}
          <button type="button" disabled={saving || removing} onClick={openRemoveDialog} className="inline-flex items-center gap-2 rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Permanently remove owner</button>
          <Link href="/admin/subscriptions" className="inline-flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800"><CreditCard className="h-3.5 w-3.5" aria-hidden="true" />Manage subscription</Link>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</p>}
      {new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("created") === "1" && <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">Owner created. Sign-in remains disabled while the subscription is Pending. Activate only after recording verified payment.</p>}

      {removeDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-owner-title"
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"
          >
            {removing ? (
              <div role="status" className="flex flex-col items-center gap-3 py-8 text-center">
                <Loading label="Removing owner" />
                <p className="text-sm font-semibold text-slate-900">Removing this owner...</p>
                <p className="text-xs text-slate-500">The owner’s account and associated records are being permanently deleted.</p>
              </div>
            ) : (
              <form onSubmit={confirmOwnerRemoval}>
                <h3 id="remove-owner-title" className="text-base font-bold text-slate-900">Permanently remove owner</h3>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  This permanently deletes the Authentication account and owner-linked records. This action cannot be undone.
                </p>
                <div className="mt-4 rounded-lg bg-slate-50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Selected Owner UID</p>
                  <p className="mt-1 break-all font-mono text-xs text-slate-900">{uid}</p>
                </div>
                <label className="mt-4 block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">Enter the Owner UID to confirm</span>
                  <input
                    autoComplete="off"
                    autoFocus
                    required
                    value={removeUidConfirmation}
                    onChange={(event) => setRemoveUidConfirmation(event.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 font-mono text-xs outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                  />
                </label>
                <label className="mt-4 block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">Type REMOVE to confirm</span>
                  <input
                    autoComplete="off"
                    required
                    value={removeTextConfirmation}
                    onChange={(event) => setRemoveTextConfirmation(event.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                  />
                </label>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRemoveDialogOpen(false)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={removeUidConfirmation !== uid || removeTextConfirmation !== "REMOVE"}
                    className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Permanently Remove
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {editing ? (
        <form onSubmit={saveOwner} className="mt-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <h3 className="text-sm font-bold text-slate-900">Edit owner details</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <EditField label="Owner name" name="ownerName" value={owner.ownerName} required maxLength={120} />
            <EditField label="Business name" name="businessName" value={owner.businessName} required maxLength={120} />
            <EditField label="Email" name="email" type="email" value={owner.email} required maxLength={254} />
            <EditField label="Mobile number" name="mobileNumber" type="tel" value={owner.mobileNumber} required maxLength={30} />
            <label className="sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Address</span><textarea name="address" defaultValue={owner.address} rows={3} maxLength={500} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>
          </div>
          <button type="submit" disabled={saving} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{saving && <Loading label="Saving owner details" size="compact" />}Save owner details</button>
        </form>
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-[1.25fr_0.75fr]">
          <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
            <h3 className="text-sm font-bold text-slate-900">Owner profile</h3>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <ProfileField icon={UserRound} label="Owner name" value={owner.ownerName} />
              <ProfileField icon={Building2} label="Business name" value={owner.businessName} />
              <ProfileField icon={Mail} label="Email" value={owner.email} />
              <ProfileField icon={Users} label="Mobile number" value={owner.mobileNumber} />
              <ProfileField icon={Building2} label="Address" value={owner.address || "Not provided"} />
              <ProfileField icon={CalendarDays} label="Created" value={formatDate(owner.createdAt)} />
              <ProfileField icon={ShieldCheck} label="Firebase UID" value={owner.uid} mono />
              <ProfileField icon={Building2} label="Shop ID" value={owner.shopId} mono />
              <ProfileField icon={ShieldCheck} label="Account status" value={owner.accountStatus} />
            </dl>
            {activeAccess && <button type="button" disabled={resetBusy} onClick={() => void sendResetEmail()} className="mt-5 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Mail className="h-3.5 w-3.5" aria-hidden="true" />{resetBusy ? "Sending email…" : "Send password reset link"}</button>}
            {!activeAccess && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">Sign-in is disabled until this owner account is activated. The owner can then use the password chosen during creation; a reset link is optional.</p>}
          </section>

          <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-bold text-slate-900">Subscription</h3><Link href="/admin/subscriptions" className="text-[11px] font-semibold text-blue-700">Manage</Link></div>
            {subscriptionError ? <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-4 text-xs text-rose-800">Subscription details could not be loaded.</p> : subscription ? (
              <>
                <p className="mt-4 text-lg font-bold text-slate-900">{subscription.planSnapshot?.name ?? subscription.planId}</p>
                <p className="mt-1 text-xs text-slate-500">{formatPlanPrice(subscription.planSnapshot)}{subscription.planSnapshot?.durationDays ? ` / ${subscription.planSnapshot.durationDays} days` : ""}</p>
                <dl className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-xs">
                  <InfoRow label="Status"><StatusBadge status={subscription.status} /></InfoRow>
                  <InfoRow label="Start date">{formatDate(subscription.startAt)}</InfoRow>
                  <InfoRow label="Expiry date">{formatDate(subscription.expiresAt)}</InfoRow>
                  <InfoRow label="Renewal date">{formatDate(subscription.renewalAt)}</InfoRow>
                  <InfoRow label="Remaining days">{subscription.remainingDays !== undefined ? `${subscription.remainingDays.toLocaleString()} day${subscription.remainingDays === 1 ? "" : "s"}` : "—"}</InfoRow>
                  <InfoRow label="Total duration">{subscription.totalDurationDays !== undefined ? `${subscription.totalDurationDays.toLocaleString()} day${subscription.totalDurationDays === 1 ? "" : "s"}` : (subscription.planSnapshot?.durationDays ? `${subscription.planSnapshot.durationDays} days` : "—")}</InfoRow>
                </dl>
              </>
            ) : <p className="mt-4 rounded-lg bg-slate-50 p-4 text-xs text-slate-500">No subscription is assigned.</p>}
          </section>

          <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 xl:col-span-2">
            <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-blue-600" aria-hidden="true" /><h3 className="text-sm font-bold text-slate-900">Business overview</h3></div>
            {overview ? (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                  {[
                    ["Employees", formatUsage(overview.employees, subscription?.planSnapshot?.limits?.employees)],
                    ["Invoice customers", `${overview.customers.toLocaleString()}`],
                    ["Products", formatUsage(overview.products, subscription?.planSnapshot?.limits?.products)],
                    ["Invoices (total)", `${overview.invoices.toLocaleString()}`],
                  ].map(([label, count]) => <div key={label} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-xl font-bold text-slate-900">{count}</p></div>)}
                </div>
                <p className="mt-3 text-[10px] leading-4 text-slate-500">{overview.customerCountNote}</p>
                <p className="mt-2 text-xs text-slate-600">Monthly invoice usage: {formatUsage(overview.monthlyInvoices, subscription?.planSnapshot?.limits?.monthlyInvoices)}. Storage consumption is not recorded by the Flutter app.</p>
                <p className="mt-2 text-xs text-slate-600">Last activity: {formatDate(overview.lastActivity)}</p>
              </>
            ) : <p className="mt-4 text-xs text-slate-500">Business metrics are unavailable.</p>}
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm xl:col-span-2">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">Payment & Receipt History</h3>
              <Link href="/admin/payments" className="text-[11px] font-semibold text-blue-700 hover:underline">
                View all payments
              </Link>
            </div>
            {payments.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      {["Receipt Ref", "Amount", "Method", "Txn / Ref ID", "Payment Date", "Status", "Attested By"].map((heading) => (
                        <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono font-semibold text-blue-700">{p.paymentReference}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">₹{p.amount.toLocaleString()}</td>
                        <td className="px-4 py-3 capitalize text-slate-700">{p.paymentMethod.replace("_", " ")}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{p.transactionReference}</td>
                        <td className="px-4 py-3 text-slate-600">{formatDate(p.paymentDate)}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{p.receivedByEmail || "Super Admin"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="p-5 text-xs text-slate-500">No payment receipts recorded for this owner yet.</p>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm xl:col-span-2">
            <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-bold text-slate-900">Subscription history</h3></div>
            {history.length ? <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>{["Action", "Plan", "Status", "Expiry", "Payment reference", "Admin", "Timestamp"].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{history.map((item, index) => <tr key={`${item.timestamp}-${index}`}><td className="px-4 py-3 font-semibold capitalize text-slate-800">{item.action.replaceAll("_", " ")}</td><td className="px-4 py-3 text-slate-700">{item.previousPlanId ?? "—"} → {item.newPlanId}</td><td className="px-4 py-3 text-slate-600">{item.previousStatus ?? "—"} → {item.newStatus}</td><td className="px-4 py-3 text-slate-600">{formatDate(item.previousExpiryDate)} → {formatDate(item.newExpiryDate)}</td><td className="px-4 py-3 text-slate-600">{item.paymentReference ?? "—"}</td><td className="px-4 py-3 text-slate-600">{item.adminEmail ?? item.adminUid}</td><td className="px-4 py-3 text-slate-600">{formatDate(item.timestamp)}</td></tr>)}</tbody></table></div> : <p className="p-5 text-xs text-slate-500">No subscription changes have been recorded.</p>}
          </section>
        </div>
      )}
    </div>
  );
}

function ProfileField({ icon: Icon, label, value, mono = false }: { icon: typeof UserRound; label: string; value: string; mono?: boolean }) {
  return <div className="min-w-0"><dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}</dt><dd className={`mt-1 break-all text-xs text-slate-800 ${mono ? "font-mono" : ""}`}>{value}</dd></div>;
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">{label}</dt><dd className="text-right font-medium text-slate-800">{children}</dd></div>;
}

function StatusBadge({ status }: { status: string }) {
  const color = status === "active" || status === "expiringSoon"
    ? "bg-emerald-50 text-emerald-700"
    : status === "expired"
      ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800";
  const label = status === "expiringSoon" ? "Expiring Soon" : status;
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize ${color}`}>{label}</span>;
}

function EditField({
  label,
  name,
  value,
  type = "text",
  required = false,
  maxLength,
}: {
  label: string;
  name: string;
  value: string;
  type?: string;
  required?: boolean;
  maxLength: number;
}) {
  return <label><span className="mb-1.5 block text-xs font-semibold text-slate-700">{label}</span><input name={name} type={type} defaultValue={value} required={required} maxLength={maxLength} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>;
}

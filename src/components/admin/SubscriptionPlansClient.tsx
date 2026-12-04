"use client";

import { useEffect, useRef, useState } from "react";
import { Loading } from "@/components/ui/Loading";
import {
  Check,
  CircleHelp,
  Crown,
  Info,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  emptySubscriptionPlan,
  SUBSCRIPTION_PLAN_IDS,
  type StorageUnit,
  type SubscriptionPlanId,
  type SubscriptionPlanSlot,
} from "@/lib/subscription-plans/schema";

interface NumericLimitDraft {
  unlimited: boolean;
  value: string;
}

interface StorageLimitDraft extends NumericLimitDraft {
  unit: StorageUnit;
}

interface PlanDraft {
  id: SubscriptionPlanId;
  name: string;
  description: string;
  priceAmount: string;
  currencyCode: string;
  durationDays: string;
  active: boolean;
  featuresText: string;
  limits: {
    employees: NumericLimitDraft;
    products: NumericLimitDraft;
    monthlyInvoices: NumericLimitDraft;
    storage: StorageLimitDraft;
  };
}

function emptyDraft(id: SubscriptionPlanId): PlanDraft {
  return {
    id,
    name: "",
    description: "",
    priceAmount: "",
    currencyCode: "",
    durationDays: "",
    active: false,
    featuresText: "",
    limits: {
      employees: { unlimited: false, value: "" },
      products: { unlimited: false, value: "" },
      monthlyInvoices: { unlimited: false, value: "" },
      storage: { unlimited: false, value: "", unit: "GB" },
    },
  };
}

function toDraft(plan: SubscriptionPlanSlot): PlanDraft {
  if (!plan.configured) return emptyDraft(plan.id);
  return {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    priceAmount: plan.priceAmount?.toString() ?? "",
    currencyCode: plan.currencyCode,
    durationDays: plan.durationDays?.toString() ?? "",
    active: plan.active,
    featuresText: plan.features.join("\n"),
    limits: {
      employees: { unlimited: plan.limits.employees === null, value: plan.limits.employees?.toString() ?? "" },
      products: { unlimited: plan.limits.products === null, value: plan.limits.products?.toString() ?? "" },
      monthlyInvoices: { unlimited: plan.limits.monthlyInvoices === null, value: plan.limits.monthlyInvoices?.toString() ?? "" },
      storage: {
        unlimited: plan.limits.storage === null,
        value: plan.limits.storage?.value.toString() ?? "",
        unit: plan.limits.storage?.unit ?? "GB",
      },
    },
  };
}

function limitValue(draft: NumericLimitDraft): number | null {
  return draft.unlimited ? null : Number(draft.value);
}

function limitEditor(
  id: SubscriptionPlanId,
  label: string,
  value: NumericLimitDraft,
  onChange: (value: NumericLimitDraft) => void,
  integer = true,
) {
  return (
    <div>
      <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">{label}</label>
      <div className="mt-1 flex gap-2">
        <input
          type="number"
          min="0"
          step={integer ? "1" : "any"}
          value={value.value}
          disabled={value.unlimited}
          onChange={(event) => onChange({ ...value, value: event.target.value })}
          aria-label={`${label} for ${id}`}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm disabled:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:disabled:bg-zinc-800"
          required={!value.unlimited}
        />
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
          <input
            type="checkbox"
            checked={value.unlimited}
            onChange={(event) => onChange({ ...value, unlimited: event.target.checked })}
          />
          Unlimited
        </label>
      </div>
    </div>
  );
}

function PlanCard({
  plan,
  draft,
  saving,
  onDraftChange,
  onSave,
}: {
  plan: SubscriptionPlanSlot;
  draft: PlanDraft;
  saving: boolean;
  onDraftChange: (draft: PlanDraft) => void;
  onSave: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  const setField = <K extends keyof PlanDraft>(key: K, value: PlanDraft[K]) => {
    onDraftChange({ ...draft, [key]: value });
  };
  const setLimit = (key: keyof PlanDraft["limits"], value: NumericLimitDraft | StorageLimitDraft) => {
    onDraftChange({ ...draft, limits: { ...draft.limits, [key]: value } });
  };
  const updateName = plan.id.replace("-", " ");

  return (
    <form onSubmit={onSave} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">{updateName}</p>
          <h2 className="mt-1 text-xl font-bold text-zinc-950 dark:text-white">{plan.name || `Plan slot ${plan.id.slice(-1)}`}</h2>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${!plan.configured ? "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" : plan.active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"}`}>
          {!plan.configured ? "Not configured" : plan.active ? "Active" : "Inactive"}
        </span>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${plan.id}-name`} className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">Plan name</label>
          <input id={`${plan.id}-name`} maxLength={80} required value={draft.name} onChange={(event) => setField("name", event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
        </div>
        <div>
          <label htmlFor={`${plan.id}-price`} className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">Price</label>
          <div className="mt-1 flex gap-2">
            <input id={`${plan.id}-price`} type="number" min="0" step="any" required value={draft.priceAmount} onChange={(event) => setField("priceAmount", event.target.value)} className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
            <input aria-label={`Currency code for ${plan.id}`} maxLength={3} minLength={3} placeholder="ISO" required value={draft.currencyCode} onChange={(event) => setField("currencyCode", event.target.value.toUpperCase())} className="w-20 rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm uppercase dark:border-zinc-700 dark:bg-zinc-900" />
          </div>
        </div>
        <div>
          <label htmlFor={`${plan.id}-duration`} className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">Duration (days)</label>
          <input id={`${plan.id}-duration`} type="number" min="1" step="1" required value={draft.durationDays} onChange={(event) => setField("durationDays", event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${plan.id}-description`} className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">Description</label>
          <textarea id={`${plan.id}-description`} maxLength={1000} rows={2} value={draft.description} onChange={(event) => setField("description", event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${plan.id}-features`} className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">Features (one per line)</label>
          <textarea id={`${plan.id}-features`} rows={3} value={draft.featuresText} onChange={(event) => setField("featuresText", event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
        </div>
      </div>

      <div className="mt-5 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">Usage limits</h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {limitEditor(plan.id, "Employees", draft.limits.employees, (value) => setLimit("employees", value))}
          {limitEditor(plan.id, "Products", draft.limits.products, (value) => setLimit("products", value))}
          {limitEditor(plan.id, "Monthly invoices", draft.limits.monthlyInvoices, (value) => setLimit("monthlyInvoices", value))}
          <div>
            <label htmlFor={`${plan.id}-storage`} className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">Storage limit</label>
            <div className="mt-1 flex gap-2">
              <input
                id={`${plan.id}-storage`}
                type="number"
                min="0"
                step="any"
                required={!draft.limits.storage.unlimited}
                disabled={draft.limits.storage.unlimited}
                value={draft.limits.storage.value}
                onChange={(event) => setLimit("storage", { ...draft.limits.storage, value: event.target.value })}
                className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm disabled:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:disabled:bg-zinc-800"
              />
              <select
                aria-label={`Storage unit for ${plan.id}`}
                value={draft.limits.storage.unit}
                onChange={(event) => setLimit("storage", { ...draft.limits.storage, unit: event.target.value as StorageUnit })}
                className="rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              >
                {(["MB", "GB", "TB"] as const).map((unit) => <option key={unit}>{unit}</option>)}
              </select>
              <label className="flex shrink-0 items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <input type="checkbox" checked={draft.limits.storage.unlimited} onChange={(event) => setLimit("storage", { ...draft.limits.storage, unlimited: event.target.checked })} />
                Unlimited
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <div>
          <label className="flex items-center gap-2 text-sm font-medium text-zinc-700 dark:text-zinc-200">
            <input type="checkbox" checked={draft.active} onChange={(event) => setField("active", event.target.checked)} />
            Active for new subscriptions
          </label>
          <p className="mt-1 text-xs text-zinc-500">Deactivation prevents new assignments only; existing subscriptions and owner access are unchanged.</p>
        </div>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
          {saving ? <Loading label="Saving subscription plan" size="compact" /> : <Save className="h-4 w-4" />}
          Save plan
        </button>
      </div>
      <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-zinc-500">
        <CircleHelp className="mt-0.5 h-4 w-4 shrink-0" />
        Plan changes are versioned and synchronized to existing subscriptions. Expiry dates, statuses, and payment history are preserved.
      </p>
    </form>
  );
}

const planCardTones = [
  "from-blue-500 to-sky-400",
  "from-blue-700 to-cyan-500",
  "from-indigo-600 to-violet-500",
];

function formatPrice(plan: SubscriptionPlanSlot): string {
  if (plan.priceAmount === null || !plan.currencyCode) return "Price not configured";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: plan.currencyCode,
    maximumFractionDigits: 2,
  }).format(plan.priceAmount);
}

function formatLimit(value: number | null): string {
  return value === null ? "Unlimited" : new Intl.NumberFormat().format(value);
}

function SavedPlanCard({
  plan,
  index,
  onEdit,
  onDelete,
  deleting,
}: {
  plan: SubscriptionPlanSlot;
  index: number;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const tone = planCardTones[index] ?? planCardTones[0];
  const sync = plan.subscriptionSync;
  const syncNeedsReview = sync?.version === plan.version && sync.status === "needs_review";
  const syncMessage = !sync || sync.version !== plan.version
    ? "Subscription snapshot synchronization has not been confirmed for this version."
    : sync.status === "complete"
      ? `${sync.processedSubscriptions} matching subscription(s) checked.`
      : sync.status === "needs_review"
        ? `${sync.reviewCount} subscription(s) need owner/Shop ID reconciliation.`
        : "Existing subscription snapshots are synchronizing.";

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_24px_rgba(27,65,122,0.07)]">
      <div className={`flex h-[68px] items-center justify-between bg-gradient-to-r px-5 ${tone}`}>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur">
          <Crown className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className={`rounded-full px-3 py-1 text-[10px] font-semibold ${
          plan.active ? "bg-emerald-100 text-emerald-800" : "bg-white/20 text-white"
        }`}>
          {plan.active ? "Active" : "Inactive"}
        </span>
      </div>

      <div className="p-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-700">
          Plan {index + 1}
        </p>
        <h2 className="mt-1 text-lg font-bold tracking-tight text-[#0b2854]">{plan.name}</h2>
        <p className="mt-1 min-h-9 text-xs leading-5 text-slate-500">
          {plan.description || "No description provided."}
        </p>

        <div className="mt-3 flex flex-wrap items-baseline gap-2 border-b border-slate-100 pb-4">
          <span className="text-2xl font-extrabold tracking-tight text-[#102e5d]">
            {formatPrice(plan)}
          </span>
          {plan.durationDays !== null && (
            <span className="text-xs text-slate-500">/ {plan.durationDays} days</span>
          )}
        </div>
        <p
          role={syncNeedsReview ? "alert" : "status"}
          className={`mt-3 rounded-lg px-3 py-2 text-[10px] leading-4 ${
            syncNeedsReview
              ? "bg-amber-50 text-amber-800"
              : sync?.version === plan.version && sync.status === "complete"
                ? "bg-emerald-50 text-emerald-800"
                : "bg-blue-50 text-blue-800"
          }`}
        >
          {syncMessage}
        </p>

        <div className="mt-4">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Features
          </p>
          {plan.features.length ? (
            <ul className="space-y-2">
              {plan.features.slice(0, 4).map((feature, featureIndex) => (
                <li key={`${feature}-${featureIndex}`} className="flex items-start gap-2 text-xs text-slate-700">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                  <span>{feature}</span>
                </li>
              ))}
              {plan.features.length > 4 && (
                <li className="text-[10px] font-medium text-blue-700">
                  +{plan.features.length - 4} more features
                </li>
              )}
            </ul>
          ) : (
            <p className="text-xs text-slate-400">No features configured.</p>
          )}
        </div>

        <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs">
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500">Employees</dt>
            <dd className="font-semibold text-slate-700">{formatLimit(plan.limits.employees)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500">Products</dt>
            <dd className="font-semibold text-slate-700">{formatLimit(plan.limits.products)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500">Monthly invoices</dt>
            <dd className="font-semibold text-slate-700">{formatLimit(plan.limits.monthlyInvoices)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500">Storage</dt>
            <dd className="font-semibold text-slate-700">
              {plan.limits.storage === null
                ? "Unlimited"
                : `${plan.limits.storage.value} ${plan.limits.storage.unit}`}
            </dd>
          </div>
        </dl>

        <button
          type="button"
          onClick={onEdit}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2.5 text-xs font-semibold text-blue-800 transition hover:border-blue-200 hover:bg-blue-50"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          Edit Plan
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={deleting}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-200 px-3 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
        >
          {deleting ? <Loading label="Deleting subscription plan" size="compact" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
          {deleting ? "Removing…" : "Delete Plan"}
        </button>
      </div>
    </article>
  );
}

export function SubscriptionPlansClient() {
  const [plans, setPlans] = useState<SubscriptionPlanSlot[] | null>(null);
  const [drafts, setDrafts] = useState<PlanDraft[]>(SUBSCRIPTION_PLAN_IDS.map(emptyDraft));
  const [savingPlan, setSavingPlan] = useState<SubscriptionPlanId | null>(null);
  const [deletingPlan, setDeletingPlan] = useState<SubscriptionPlanId | null>(null);
  const [modalPlanId, setModalPlanId] = useState<SubscriptionPlanId | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncPollingStopped, setSyncPollingStopped] = useState(false);
  const syncPollCount = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/subscription-plans", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Plan configuration could not be loaded.");
        return result as { plans: SubscriptionPlanSlot[] };
      })
      .then((result) => {
        setPlans(result.plans);
        setDrafts(result.plans.map(toDraft));
        syncPollCount.current = 0;
        setSyncPollingStopped(false);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Plan configuration could not be loaded.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const syncInProgress = plans?.some((plan) =>
    plan.subscriptionSync?.version === plan.version &&
    (plan.subscriptionSync.status === "pending" || plan.subscriptionSync.status === "running"),
  ) ?? false;

  useEffect(() => {
    if (!syncInProgress) {
      syncPollCount.current = 0;
      return;
    }
    if (syncPollCount.current >= 6) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      syncPollCount.current += 1;
      fetch("/api/admin/subscription-plans", {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (response) => {
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Plan synchronization status could not be loaded.");
          return result as { plans: SubscriptionPlanSlot[] };
        })
        .then((result) => {
          setPlans(result.plans);
          const stillSynchronizing = result.plans.some((plan) =>
            plan.subscriptionSync?.version === plan.version &&
            (plan.subscriptionSync.status === "pending" || plan.subscriptionSync.status === "running"),
          );
          if (syncPollCount.current >= 6 && stillSynchronizing) {
            setSyncPollingStopped(true);
          }
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) {
            setError(cause instanceof Error
              ? cause.message
              : "Plan synchronization status could not be loaded.");
          }
        });
    }, 5000);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [syncInProgress, plans]);

  function updateDraft(id: SubscriptionPlanId, draft: PlanDraft) {
    setDrafts((current) => current.map((item) => item.id === id ? draft : item));
  }

  const savedPlans = plans?.filter((plan) => plan.configured) ?? [];
  const availablePlan = plans?.find((plan) => !plan.configured);
  const selectedPlan = plans?.find((plan) => plan.id === modalPlanId) ?? null;
  const selectedDraft = drafts.find((draft) => draft.id === modalPlanId) ?? null;
  const maxPlansReached = !loading && savedPlans.length >= SUBSCRIPTION_PLAN_IDS.length;

  function openPlanForm(plan: SubscriptionPlanSlot) {
    updateDraft(plan.id, toDraft(plan));
    setError(null);
    setNotice(null);
    setModalPlanId(plan.id);
  }

  function closePlanForm() {
    if (savingPlan) return;
    if (selectedPlan) updateDraft(selectedPlan.id, toDraft(selectedPlan));
    setModalPlanId(null);
    setError(null);
  }

  async function savePlan(id: SubscriptionPlanId, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = drafts.find((item) => item.id === id);
    const currentPlan = plans?.find((item) => item.id === id);
    if (!draft || !currentPlan) return;
    if (currentPlan.active && !draft.active && !window.confirm("Deactivate this plan for new subscriptions? Existing subscriptions and owner access will remain unchanged.")) {
      return;
    }

    setSavingPlan(id);
    syncPollCount.current = 0;
    setSyncPollingStopped(false);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        id: draft.id,
        name: draft.name,
        description: draft.description,
        priceAmount: Number(draft.priceAmount),
        currencyCode: draft.currencyCode,
        durationDays: Number(draft.durationDays),
        active: draft.active,
        features: draft.featuresText.split("\n").map((feature) => feature.trim()).filter(Boolean),
        limits: {
          employees: limitValue(draft.limits.employees),
          products: limitValue(draft.limits.products),
          monthlyInvoices: limitValue(draft.limits.monthlyInvoices),
          storage: draft.limits.storage.unlimited
            ? null
            : { value: Number(draft.limits.storage.value), unit: draft.limits.storage.unit },
        },
        expectedVersion: currentPlan.version,
      };
      const response = await fetch("/api/admin/subscription-plans", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        const details = Array.isArray(result.details) ? ` ${result.details.join(" ")}` : "";
        throw new Error(`${result.error || "Plan could not be saved."}${details}`);
      }

      const savedPlan = result.plan as SubscriptionPlanSlot;
      setPlans((current) => current?.map((item) => item.id === id ? savedPlan : item) ?? null);
      setDrafts((current) => current.map((item) => item.id === id ? toDraft(savedPlan) : item));
      const sync = savedPlan.subscriptionSync;
      const syncNotice = sync?.version !== savedPlan.version
        ? "Synchronization status is not yet available."
        : sync.status === "complete"
          ? `${sync.processedSubscriptions} matching subscription(s) checked.`
          : sync.status === "needs_review"
            ? `${sync.reviewCount} subscription(s) need owner/Shop ID reconciliation.`
            : "Existing subscription snapshots are synchronizing.";
      setNotice(`${savedPlan.name} was saved. ${syncNotice} Historical records are preserved.`);
      setModalPlanId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Plan could not be saved.");
    } finally {
      setSavingPlan(null);
    }
  }

  async function deletePlan(plan: SubscriptionPlanSlot) {
    if (savingPlan || deletingPlan) return;
    if (!window.confirm(`Permanently remove ${plan.name}? Plans assigned to any owner cannot be removed.`)) return;

    setDeletingPlan(plan.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/subscription-plans", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: plan.id, expectedVersion: plan.version }),
      });
      const result = await response.json();
      if (!response.ok || result.deleted !== true) {
        throw new Error(result.error || "Plan could not be removed.");
      }
      const emptyPlan = emptySubscriptionPlan(plan.id);
      setPlans((current) => current?.map((item) => item.id === plan.id ? emptyPlan : item) ?? null);
      setDrafts((current) => current.map((item) => item.id === plan.id ? toDraft(emptyPlan) : item));
      setNotice(`${plan.name} was removed. Historical subscription records are preserved.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Plan could not be removed.");
    } finally {
      setDeletingPlan(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6 lg:px-8">
      <section className="mb-5 flex flex-col gap-4 rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 via-blue-100/70 to-indigo-50 p-4 shadow-[0_5px_18px_rgba(37,99,235,0.08)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-md shadow-blue-600/20">
            <Crown className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[#0b2854]">Subscription Plans</h2>
            <p className="mt-1 text-xs text-slate-600">Manage up to three plans for business owners</p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading || !availablePlan}
          onClick={() => availablePlan && openPlanForm(availablePlan)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Plan
        </button>
      </section>

      {maxPlansReached && (
        <div role="status" className="mb-5 flex items-start gap-2.5 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
          The maximum of three saved subscription plans has been reached.
        </div>
      )}
      {error && !selectedPlan && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
      {syncPollingStopped && syncInProgress && (
        <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Synchronization is still pending. Reload this page later to check its status.
        </div>
      )}

      {loading ? (
        <div className="flex min-h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500" aria-busy="true">
          <Loading label="Loading saved plans" />
        </div>
      ) : !plans ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Plan configuration could not be loaded.
        </div>
      ) : savedPlans.length ? (
        <>
          <section aria-label="Saved subscription plans" className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3">
            {savedPlans.map((plan) => (
              <SavedPlanCard
                key={plan.id}
                plan={plan}
                index={SUBSCRIPTION_PLAN_IDS.indexOf(plan.id)}
                onEdit={() => openPlanForm(plan)}
                onDelete={() => void deletePlan(plan)}
                deleting={deletingPlan === plan.id}
              />
            ))}
          </section>
          <section className="mt-5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_5px_18px_rgba(27,65,122,0.05)] sm:p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-[#0b2854]">Plan Features Overview</h2>
                <p className="mt-0.5 text-[10px] text-slate-500">{savedPlans.length} of 3 plans configured</p>
              </div>
            </div>
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2.5 text-[10px] leading-4 text-blue-900">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
              <span>Plan revisions are preserved. Plan edits synchronize configured snapshots to existing subscriptions without changing expiry dates, statuses, or payment history. Deactivation only prevents new assignments.</span>
            </div>
          </section>
        </>
      ) : (
        <section className="mt-7 rounded-2xl border border-slate-200/80 bg-white px-5 py-12 text-center shadow-[0_8px_24px_rgba(27,65,122,0.05)] sm:py-16">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Crown className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-bold text-[#0b2854]">No subscription plans yet</h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-slate-500">
            Add your first plan when its approved details are ready. No sample prices or limits are prefilled.
          </p>
          <button
            type="button"
            disabled={!availablePlan}
            onClick={() => availablePlan && openPlanForm(availablePlan)}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Your First Plan
          </button>
        </section>
      )}

      {selectedPlan && selectedDraft && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6">
          <button
            type="button"
            aria-label="Close plan form"
            onClick={closePlanForm}
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="subscription-plan-dialog-title"
            className="relative z-10 max-h-[94svh] w-full max-w-[760px] overflow-y-auto rounded-2xl border border-white/80 bg-white p-3 shadow-[0_24px_80px_rgba(11,38,83,0.28)] sm:p-5"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <div>
                <h2 id="subscription-plan-dialog-title" className="text-base font-bold text-[#0b2854]">
                  {selectedPlan.configured ? "Edit Subscription Plan" : "Add Subscription Plan"}
                </h2>
                <p className="mt-0.5 text-[10px] text-slate-500">Plan {selectedPlan.id.slice(-1)} of 3</p>
              </div>
              <button
                type="button"
                disabled={savingPlan !== null}
                onClick={closePlanForm}
                aria-label="Close"
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <PlanCard
              key={selectedPlan.id}
              plan={selectedPlan}
              draft={selectedDraft}
              saving={savingPlan === selectedPlan.id}
              onDraftChange={(value) => updateDraft(selectedPlan.id, value)}
              onSave={(event) => void savePlan(selectedPlan.id, event)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

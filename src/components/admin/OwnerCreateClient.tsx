"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Loading } from "@/components/ui/Loading";
import type { SubscriptionPlanSlot } from "@/lib/subscription-plans/schema";

function formatPrice(plan: SubscriptionPlanSlot): string {
  if (plan.priceAmount === null || !plan.currencyCode) return "Price unavailable";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: plan.currencyCode,
    maximumFractionDigits: 2,
  }).format(plan.priceAmount);
}

export function OwnerCreateClient() {
  const router = useRouter();
  const [plans, setPlans] = useState<SubscriptionPlanSlot[]>([]);
  const [planId, setPlanId] = useState("");
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activePlans = useMemo(() => plans.filter((plan) => plan.configured && plan.active), [plans]);
  const selectedPlan = activePlans.find((plan) => plan.id === planId) ?? null;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/subscription-plans", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Plan configuration could not be loaded.");
        return result as { plans: SubscriptionPlanSlot[] };
      })
      .then((result) => setPlans(result.plans))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Plan configuration could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPlans(false);
      });
    return () => controller.abort();
  }, []);

  async function createOwner(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!planId) {
      setError("Select an active subscription plan before creating the owner.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    const confirmPassword = form.get("confirmPassword");
    if (typeof password !== "string" || password !== confirmPassword) {
      setError("Password and confirmation must match.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/owners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerName: form.get("ownerName"),
          businessName: form.get("businessName"),
          email: form.get("email"),
          mobileNumber: form.get("mobileNumber"),
          address: form.get("address"),
          planId,
          password,
          confirmPassword,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Owner could not be created.");
      router.push(`/admin/owners/${encodeURIComponent(result.owner.uid)}?created=1`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner could not be created.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-5 sm:px-6 lg:px-8">
      <Link href="/admin/owners" className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:text-blue-900"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to owners</Link>
      <div className="mt-4">
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Create Business Owner</h2>
        <p className="mt-1 text-xs text-slate-500">The account remains disabled until its subscription is explicitly activated.</p>
      </div>
      <form onSubmit={createOwner} className="mt-5 space-y-5">
        <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <h3 className="text-sm font-bold text-slate-900">Owner and business details</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Owner name" name="ownerName" autoComplete="name" required maxLength={120} />
            <Field label="Business name" name="businessName" required maxLength={120} />
            <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} />
            <Field label="Mobile number" name="mobileNumber" type="tel" autoComplete="tel" required maxLength={30} />
            <PasswordField
              label="Password"
              name="password"
              visible={showPassword}
              onToggle={() => setShowPassword((value) => !value)}
            />
            <PasswordField
              label="Confirm password"
              name="confirmPassword"
              visible={showConfirmPassword}
              onToggle={() => setShowConfirmPassword((value) => !value)}
            />
            <p className="text-[11px] leading-5 text-slate-500 sm:col-span-2">Use 8–128 characters. The password is not saved by this page after submission.</p>
            <label className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Address <span className="font-normal text-slate-400">(optional)</span></span>
              <textarea name="address" rows={3} maxLength={500} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
            </label>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <h3 className="text-sm font-bold text-slate-900">Subscription plan</h3>
          <p className="mt-1 text-xs text-slate-500">Plans are loaded from Subscription Plan Management. Newly assigned subscriptions start Pending.</p>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Select plan <span className="text-rose-600">*</span></span>
            <select required disabled={loadingPlans || activePlans.length === 0} value={planId} onChange={(event) => setPlanId(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm disabled:bg-slate-50">
              <option value="">{loadingPlans ? "Loading available plans…" : activePlans.length ? "Choose an active plan" : "No active plans available"}</option>
              {activePlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} — {formatPrice(plan)} / {plan.durationDays} days</option>)}
            </select>
          </label>
          {selectedPlan && (
            <dl className="mt-4 grid gap-3 rounded-lg bg-blue-50/70 p-4 sm:grid-cols-3">
              <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">Plan</dt><dd className="mt-1 text-sm font-semibold text-slate-900">{selectedPlan.name}</dd></div>
              <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">Price</dt><dd className="mt-1 text-sm font-semibold text-slate-900">{formatPrice(selectedPlan)}</dd></div>
              <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">Duration</dt><dd className="mt-1 text-sm font-semibold text-slate-900">{selectedPlan.durationDays} days</dd></div>
              {selectedPlan.description && <dd className="text-xs leading-5 text-slate-600 sm:col-span-3">{selectedPlan.description}</dd>}
            </dl>
          )}
          {!loadingPlans && activePlans.length === 0 && !error && <p role="alert" className="mt-3 text-xs text-amber-800">Configure and activate a plan before creating an owner.</p>}
        </section>

        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>The password is sent only to Firebase Authentication, never stored in Firestore or returned by the API. The account remains disabled until its Pending subscription is activated; no first-login password change is forced.</p>
        </div>
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Link href="/admin/owners" className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700">Cancel</Link>
          <button type="submit" disabled={saving || loadingPlans || !planId} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? <Loading label="Creating owner" size="compact" /> : null}
            {saving ? "Creating owner…" : "Create Owner with Assigned Plan"}
          </button>
        </div>
      </form>
    </div>
  );
}

function PasswordField({
  label,
  name,
  visible,
  onToggle,
}: {
  label: string;
  name: string;
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <label>
      <span className="mb-1.5 block text-xs font-semibold text-slate-700">{label} <span className="text-rose-600">*</span></span>
      <span className="relative block">
        <input
          name={name}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
          className="w-full rounded-lg border border-slate-200 px-3 py-2.5 pr-10 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center text-slate-500 hover:text-slate-800"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </span>
    </label>
  );
}

function Field({
  label,
  name,
  type = "text",
  autoComplete,
  required = false,
  maxLength,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  required?: boolean;
  maxLength: number;
}) {
  return (
    <label>
      <span className="mb-1.5 block text-xs font-semibold text-slate-700">{label} {required && <span className="text-rose-600">*</span>}</span>
      <input name={name} type={type} autoComplete={autoComplete} required={required} maxLength={maxLength} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
    </label>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { Loading } from "@/components/ui/Loading";
import {
  BellOff,
  Building2,
  CheckCircle2,
  FileText,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  ShieldCheck,
} from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase/client";
import {
  SUPPORTED_GST_RATES,
  validatePlatformSettingsInput,
  type PlatformSettings,
  type PlatformSettingsInput,
} from "@/lib/settings/schema";

interface SettingsApiResponse {
  settings: PlatformSettings;
  account: {
    uid: string;
    email: string | null;
    emailVerified: boolean;
    role: string;
  };
  sessionPolicy: {
    standardDays: number;
    rememberMeDays: number;
    httpOnlyCookie: boolean;
    revocationChecked: boolean;
  };
  system: {
    appVersion: string;
    firebaseProjectId: string;
    adminSdkReady: boolean;
    notificationsGatewayConfigured: boolean;
  };
}

function toFormInput(s: PlatformSettings): PlatformSettingsInput {
  return {
    applicationName: s.applicationName,
    shortName: s.shortName,
    description: s.description,
    supportEmail: s.supportEmail,
    supportPhone: s.supportPhone,
    companyAddress: s.companyAddress,
    defaultGstRate: s.defaultGstRate,
    invoiceFooterNote: s.invoiceFooterNote,
  };
}

export function SettingsClient() {
  const [data, setData] = useState<SettingsApiResponse | null>(null);
  const [savedSettings, setSavedSettings] = useState<PlatformSettings | null>(null);
  const [form, setForm] = useState<PlatformSettingsInput | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [resetSending, setResetSending] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showError = useCallback((msg: string | null) => {
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setError(msg);
    if (msg) {
      errorTimerRef.current = setTimeout(() => {
        setError(null);
        errorTimerRef.current = null;
      }, 3000);
    }
  }, []);

  const showNotice = useCallback((msg: string | null) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(msg);
    if (msg) {
      noticeTimerRef.current = setTimeout(() => {
        setNotice(null);
        noticeTimerRef.current = null;
      }, 3000);
    }
  }, []);

  const showResetError = useCallback((msg: string | null) => {
    if (resetErrorTimerRef.current) {
      clearTimeout(resetErrorTimerRef.current);
      resetErrorTimerRef.current = null;
    }
    setResetError(msg);
    if (msg) {
      resetErrorTimerRef.current = setTimeout(() => {
        setResetError(null);
        resetErrorTimerRef.current = null;
      }, 3000);
    }
  }, []);

  const showResetNotice = useCallback((msg: string | null) => {
    if (resetNoticeTimerRef.current) {
      clearTimeout(resetNoticeTimerRef.current);
      resetNoticeTimerRef.current = null;
    }
    setResetNotice(msg);
    if (msg) {
      resetNoticeTimerRef.current = setTimeout(() => {
        setResetNotice(null);
        resetNoticeTimerRef.current = null;
      }, 3000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (resetErrorTimerRef.current) clearTimeout(resetErrorTimerRef.current);
      if (resetNoticeTimerRef.current) clearTimeout(resetNoticeTimerRef.current);
    };
  }, []);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    showError(null);
    showNotice(null);
    setRefreshTick((t) => t + 1);
  }, [showError, showNotice]);

  useEffect(() => {
    let active = true;

    fetch("/api/admin/settings", { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Failed to load settings.");
        }
        return json as SettingsApiResponse;
      })
      .then((resData) => {
        if (!active) return;
        setData(resData);
        setSavedSettings(resData.settings);
        setForm(toFormInput(resData.settings));
        setFieldErrors({});
        showError(null);
      })
      .catch((err) => {
        if (!active) return;
        showError(err instanceof Error ? err.message : "Failed to load settings.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [refreshTick, showError]);

  const isDirty = useMemo(() => {
    if (!savedSettings || !form) return false;
    const base = toFormInput(savedSettings);
    return (
      base.applicationName !== form.applicationName ||
      base.shortName !== form.shortName ||
      base.description !== form.description ||
      base.supportEmail !== form.supportEmail ||
      base.supportPhone !== form.supportPhone ||
      base.companyAddress !== form.companyAddress ||
      base.defaultGstRate !== form.defaultGstRate ||
      base.invoiceFooterNote !== form.invoiceFooterNote
    );
  }, [form, savedSettings]);

  function updateField<K extends keyof PlatformSettingsInput>(
    key: K,
    value: PlatformSettingsInput[K],
  ) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    showNotice(null);
    showError(null);
  }

  function handleResetForm() {
    if (!savedSettings) return;
    setForm(toFormInput(savedSettings));
    setFieldErrors({});
    showError(null);
    showNotice(null);
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;

    showError(null);
    showNotice(null);

    const validation = validatePlatformSettingsInput(form);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      showError("Please correct the highlighted fields before saving.");
      return;
    }

    setFieldErrors({});
    setSaving(true);

    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.value),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.errors && typeof json.errors === "object") {
          setFieldErrors(json.errors);
        }
        throw new Error(json.error || "Failed to save settings.");
      }

      const updated = json.settings as PlatformSettings;
      setSavedSettings(updated);
      setForm(toFormInput(updated));
      setData((prev) => (prev ? { ...prev, settings: updated } : prev));
      showNotice(json.message || "Platform settings saved successfully.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendPasswordReset() {
    const email = data?.account.email;
    if (!email || resetSending) return;

    setResetSending(true);
    showResetNotice(null);
    showResetError(null);

    try {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error("Firebase Web Auth is not configured in this browser.");
      }
      await sendPasswordResetEmail(auth, email);
      showResetNotice(`Password reset link sent to ${email}.`);
    } catch (err) {
      showResetError(
        err instanceof Error ? err.message : "Could not send password reset email.",
      );
    } finally {
      setResetSending(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex min-h-64 items-center justify-center rounded-xl border border-slate-200 bg-white">
          <Loading label="Loading settings…" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      {/* Top Action Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {savedSettings?.persisted && savedSettings.updatedAt
              ? `Last saved on ${new Date(savedSettings.updatedAt).toLocaleString("en-IN")}${
                  savedSettings.updatedByEmail ? ` by ${savedSettings.updatedByEmail}` : ""
                }`
              : "Using default platform configuration (not yet customized in Firestore)."}
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing || saving}
          onClick={handleRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-teal-600" : ""}`} />
          <span>Reload Settings</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      <div className="space-y-6">
        {/* Editable Settings Form */}
        {form && (
          <form onSubmit={handleSaveSettings} className="space-y-6">
            {/* Section A: General & Branding Settings */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">General & Branding Settings</h2>
                    <p className="text-[11px] text-slate-500">
                      Platform display details and support contact information stored in Firestore
                    </p>
                  </div>
                </div>
                <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 sm:flex">
                  <img
                    src="/tg%20logo.jpeg"
                    alt="TGSoft Logo"
                    className="h-6 w-6 rounded object-contain bg-white"
                  />
                  <span className="text-[11px] font-medium text-slate-600">Portal Logo</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-app-name" className="block text-xs font-semibold text-slate-700">
                    Application Name *
                  </label>
                  <input
                    id="settings-app-name"
                    type="text"
                    required
                    maxLength={80}
                    value={form.applicationName}
                    onChange={(e) => updateField("applicationName", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                  {fieldErrors.applicationName && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.applicationName}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-short-name" className="block text-xs font-semibold text-slate-700">
                    Short Name *
                  </label>
                  <input
                    id="settings-short-name"
                    type="text"
                    required
                    maxLength={40}
                    value={form.shortName}
                    onChange={(e) => updateField("shortName", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                  {fieldErrors.shortName && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.shortName}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="settings-description" className="block text-xs font-semibold text-slate-700">
                    Platform Description
                  </label>
                  <textarea
                    id="settings-description"
                    rows={2}
                    maxLength={240}
                    value={form.description}
                    onChange={(e) => updateField("description", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                  {fieldErrors.description && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.description}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-support-email" className="block text-xs font-semibold text-slate-700">
                    Support Email
                  </label>
                  <input
                    id="settings-support-email"
                    type="email"
                    maxLength={254}
                    placeholder="support@tgsoft.in"
                    value={form.supportEmail}
                    onChange={(e) => updateField("supportEmail", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                  {fieldErrors.supportEmail && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.supportEmail}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-support-phone" className="block text-xs font-semibold text-slate-700">
                    Support Phone
                  </label>
                  <input
                    id="settings-support-phone"
                    type="text"
                    maxLength={30}
                    placeholder="+91 9876543210"
                    value={form.supportPhone}
                    onChange={(e) => updateField("supportPhone", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                  {fieldErrors.supportPhone && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.supportPhone}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="settings-address" className="block text-xs font-semibold text-slate-700">
                    Business / Registered Address
                  </label>
                  <input
                    id="settings-address"
                    type="text"
                    maxLength={300}
                    placeholder="Registered office address"
                    value={form.companyAddress}
                    onChange={(e) => updateField("companyAddress", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                  {fieldErrors.companyAddress && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.companyAddress}</p>
                  )}
                </div>
              </div>
            </section>

            {/* Section B: Billing & Document Defaults */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <FileText className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Billing & Document Defaults</h2>
                  <p className="text-[11px] text-slate-500">
                    Default tax rate and footer text for Super Admin billing documents
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-gst-rate" className="block text-xs font-semibold text-slate-700">
                    Default GST Rate (%)
                  </label>
                  <select
                    id="settings-gst-rate"
                    value={form.defaultGstRate}
                    onChange={(e) => updateField("defaultGstRate", Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  >
                    {SUPPORTED_GST_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        {rate === 0 ? "0% (Nil)" : `${rate}% GST`}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.defaultGstRate && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.defaultGstRate}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-footer-note" className="block text-xs font-semibold text-slate-700">
                    Invoice / Receipt Footer Note
                  </label>
                  <input
                    id="settings-footer-note"
                    type="text"
                    maxLength={300}
                    value={form.invoiceFooterNote}
                    onChange={(e) => updateField("invoiceFooterNote", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                  {fieldErrors.invoiceFooterNote && (
                    <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.invoiceFooterNote}</p>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={!isDirty || saving}
                  onClick={handleResetForm}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Changes</span>
                </button>
                <button
                  type="submit"
                  disabled={saving || !isDirty}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-800 disabled:opacity-50"
                >
                  {saving ? <Loading label="Saving…" size="compact" /> : <Save className="h-3.5 w-3.5" />}
                  <span>{saving ? "Saving Settings…" : "Save Settings"}</span>
                </button>
              </div>
            </section>
          </form>
        )}

        {/* Section C: Account & Security */}
        {data && (
          <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Account & Security</h2>
                <p className="text-[11px] text-slate-500">
                  Verified Super Admin identity and active server session policy
                </p>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Signed-in Email</dt>
                <dd className="mt-1 truncate font-bold text-slate-900">{data.account.email || "—"}</dd>
                <dd className="mt-0.5 text-[11px] font-medium text-emerald-700">
                  Verified
                </dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Authorization Role</dt>
                <dd className="mt-1 font-bold text-slate-900 uppercase">{data.account.role}</dd>
                <dd className="mt-0.5 font-mono text-[10px] text-slate-500 truncate">UID: {data.account.uid}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Session Duration</dt>
                <dd className="mt-1 font-bold text-slate-900">
                  {data.sessionPolicy.standardDays} Days (Remember me: {data.sessionPolicy.rememberMeDays} Days)
                </dd>
                <dd className="mt-0.5 text-[11px] text-slate-500">HttpOnly · Revocation checked</dd>
              </div>
              <div className="flex flex-col justify-between rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Password Management</dt>
                  <dd className="mt-1 text-[11px] text-slate-600">Send a Firebase password reset link to your email.</dd>
                </div>
                <button
                  type="button"
                  disabled={!data.account.email || resetSending}
                  onClick={() => void handleSendPasswordReset()}
                  className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{resetSending ? "Sending…" : "Send Password Reset Email"}</span>
                </button>
              </div>
            </dl>

            {resetError && (
              <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {resetError}
              </div>
            )}
            {resetNotice && (
              <div role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {resetNotice}
              </div>
            )}
          </section>
        )}

        {/* Section D: Notification & Application Status */}
        {data && (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <BellOff className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Notification Preferences</h2>
                  <p className="text-[11px] text-slate-500">Automated notification gateway status</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Automated email, SMS, or push notification gateways are not configured in this Super Admin portal.
                Manual sharing is available via WhatsApp and PDF downloads in the Invoices and Payments modules.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700">
                  <Server className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Application Configuration</h2>
                  <p className="text-[11px] text-slate-500">Read-only runtime environment status</p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">Firebase Project ID</dt>
                  <dd className="mt-0.5 font-mono font-bold text-slate-900">{data.system.firebaseProjectId}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">Portal Version</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-800">{data.system.appVersion}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">Admin SDK Status</dt>
                  <dd className={`mt-0.5 font-semibold ${data.system.adminSdkReady ? "text-emerald-700" : "text-rose-700"}`}>
                    {data.system.adminSdkReady ? "Configured & Validated" : "Not Configured"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">Settings Storage</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-slate-700">super_admin_settings/platform</dd>
                </div>
              </dl>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

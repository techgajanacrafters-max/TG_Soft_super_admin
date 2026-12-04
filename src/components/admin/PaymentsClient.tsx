"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loading } from "@/components/ui/Loading";
import Link from "next/link";
import {
  CreditCard,
  Download,
  Filter,
  Pencil,
  Plus,
  Receipt,
  ReceiptText,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import type { PaymentMethod, PaymentStatus, PaymentUpdateInput } from "@/lib/payments/schema";
import { generateReceiptPdfBlob } from "@/lib/payments/receipt-pdf";

interface PaymentRow {
  id: string;
  paymentReference: string;
  ownerUid: string;
  ownerName: string;
  businessName: string;
  shopId: string;
  email: string;
  planId: string | null;
  planName: string | null;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentDate: string | null;
  transactionReference: string;
  notes: string;
  receivedByUid: string;
  receivedByEmail: string | null;
  status: PaymentStatus;
  createdAt: string | null;
  updatedAt: string | null;
}

interface OwnerOption {
  uid: string;
  ownerName: string;
  businessName: string;
  shopId: string;
}

const methodLabels: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  other: "Other",
};

const statusLabels: Record<PaymentStatus, string> = {
  completed: "Received / Completed",
  pending: "Pending Verification",
  failed: "Failed / Rejected",
};

function formatCurrency(amount: number, currency = "INR"): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export function PaymentsClient() {
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [owners, setOwners] = useState<OwnerOption[]>([]);
  const [total, setTotal] = useState(0);
  const [totalCollected, setTotalCollected] = useState(0);
  const [methodTotals, setMethodTotals] = useState<Record<string, number>>({});
  const [statusTotals, setStatusTotals] = useState<Record<string, number>>({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [selectedOwner, setSelectedOwner] = useState("");
  const [selectedMethod, setSelectedMethod] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Modals
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [detailPayment, setDetailPayment] = useState<PaymentRow | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRow | null>(null);
  const [paymentToDelete, setPaymentToDelete] = useState<PaymentRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [editPayment, setEditPayment] = useState<PaymentRow | null>(null);
  const [editForm, setEditForm] = useState<PaymentUpdateInput>({});
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadPdfError, setDownloadPdfError] = useState<string | null>(null);

  // Auto-dismiss timers (maximum 3 seconds / 3000 ms)
  const noticeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const errorTimerRef = useRef<NodeJS.Timeout | null>(null);
  const editErrorTimerRef = useRef<NodeJS.Timeout | null>(null);
  const deleteErrorTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showNotice = useCallback((msg: string | null) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice(msg);
    if (msg) {
      noticeTimerRef.current = setTimeout(() => {
        setNotice(null);
        noticeTimerRef.current = null;
      }, 3000);
    }
  }, []);

  const showError = useCallback((msg: string | null) => {
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    setError(msg);
    if (msg) {
      errorTimerRef.current = setTimeout(() => {
        setError(null);
        errorTimerRef.current = null;
      }, 3000);
    }
  }, []);

  const showEditError = useCallback((msg: string | null) => {
    if (editErrorTimerRef.current) clearTimeout(editErrorTimerRef.current);
    setEditError(msg);
    if (msg) {
      editErrorTimerRef.current = setTimeout(() => {
        setEditError(null);
        editErrorTimerRef.current = null;
      }, 3000);
    }
  }, []);

  const showDeleteError = useCallback((msg: string | null) => {
    if (deleteErrorTimerRef.current) clearTimeout(deleteErrorTimerRef.current);
    setDeleteError(msg);
    if (msg) {
      deleteErrorTimerRef.current = setTimeout(() => {
        setDeleteError(null);
        deleteErrorTimerRef.current = null;
      }, 3000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      if (editErrorTimerRef.current) clearTimeout(editErrorTimerRef.current);
      if (deleteErrorTimerRef.current) clearTimeout(deleteErrorTimerRef.current);
    };
  }, []);

  async function handleDownloadReceiptPdf(p: PaymentRow) {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setDownloadPdfError(null);

    try {
      const blob = await generateReceiptPdfBlob({
        receiptNo: p.paymentReference,
        ownerName: p.ownerName,
        businessName: p.businessName,
        shopId: p.shopId,
        date: formatDateTime(p.paymentDate),
        method: methodLabels[p.paymentMethod] || p.paymentMethod,
        transactionReference: p.transactionReference,
        amount: formatCurrency(p.amount, p.currency),
        attestation: p.receivedByEmail || p.receivedByUid,
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `TGSoft_Receipt_${p.paymentReference}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("[Receipt PDF] Download failed:", err);
      setDownloadPdfError(err instanceof Error ? err.message : "Failed to generate receipt PDF.");
    } finally {
      setDownloadingPdf(false);
    }
  }

  function openEditDialog(p: PaymentRow) {
    setEditPayment(p);
    showEditError(null);
    setEditForm({
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      paymentDate: p.paymentDate ? p.paymentDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
      transactionReference: p.transactionReference === "—" ? "" : p.transactionReference,
      notes: p.notes,
      status: p.status,
    });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editPayment) return;
    setEditing(true);
    showEditError(null);

    try {
      const response = await fetch(`/api/admin/payments/${encodeURIComponent(editPayment.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Payment record could not be updated.");
      }

      showNotice("Payment updated successfully.");
      setEditPayment(null);
      void loadPayments();

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("tgsoft:payment-updated", { detail: { action: "edit", payment: result.payment } }));
        if (window.localStorage) {
          localStorage.setItem("tgsoft:last_payment_timestamp", String(Date.now()));
        }
      }
    } catch (err) {
      showEditError(err instanceof Error ? err.message : "Payment record could not be updated.");
    } finally {
      setEditing(false);
    }
  }

  const loadOwners = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/admin/owners?pageSize=100", { cache: "no-store", signal });
      const result = await response.json();
      if (response.ok && result.owners) {
        setOwners(result.owners.map((o: any) => ({
          uid: o.uid,
          ownerName: o.ownerName,
          businessName: o.businessName,
          shopId: o.shopId,
        })));
      }
    } catch {
      // Non-fatal, owners list for quick select in filter/add
    }
  }, []);

  const loadPayments = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      q: query,
      ownerUid: selectedOwner,
      paymentMethod: selectedMethod,
      status: selectedStatus,
      fromDate,
      toDate,
    });

    try {
      const response = await fetch(`/api/admin/payments?${params}`, { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Payment records could not be loaded.");
      setPayments(result.payments || []);
      setTotal(result.total || 0);
      setTotalCollected(result.totalCollected || 0);
      setMethodTotals(result.methodTotals || {});
      setStatusTotals(result.statusTotals || {});
    } catch (cause) {
      if (!signal?.aborted) {
        setPayments([]);
        setError(cause instanceof Error ? cause.message : "Payment records could not be loaded.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [fromDate, query, selectedMethod, selectedOwner, selectedStatus, toDate]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void loadOwners(controller.signal);
      void loadPayments(controller.signal);
    });
    return () => controller.abort();
  }, [loadOwners, loadPayments]);

  function applySearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(search.trim());
  }

  function handleExportCsv() {
    const params = new URLSearchParams({
      q: query,
      ownerUid: selectedOwner,
      paymentMethod: selectedMethod,
      status: selectedStatus,
      fromDate,
      toDate,
      format: "csv",
    });
    window.location.href = `/api/admin/payments?${params}`;
  }

  async function handleAddPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      ownerUid: String(form.get("ownerUid") || ""),
      amount: Number(form.get("amount")),
      currency: "INR",
      paymentMethod: String(form.get("paymentMethod") || "cash"),
      paymentDate: String(form.get("paymentDate") || new Date().toISOString()),
      transactionReference: String(form.get("transactionReference") || ""),
      notes: String(form.get("notes") || ""),
      status: String(form.get("status") || "completed"),
    };

    setSaving(true);
    showError(null);
    showNotice(null);

    try {
      const response = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Payment could not be recorded.");

      setAddDialogOpen(false);
      showNotice(`Payment recorded successfully with reference ${result.payment.paymentReference}.`);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("tgsoft:payment-updated", { detail: result.payment }));
        try {
          localStorage.setItem("tgsoft:last_payment_timestamp", String(Date.now()));
        } catch {}
      }
      await loadPayments();
    } catch (cause) {
      showError(cause instanceof Error ? cause.message : "Payment could not be recorded.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePayment() {
    if (!paymentToDelete) return;
    setDeleting(true);
    showDeleteError(null);

    try {
      const response = await fetch(`/api/admin/payments/${encodeURIComponent(paymentToDelete.id)}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Payment could not be removed.");
      }

      const refNumber = paymentToDelete.paymentReference;
      setPaymentToDelete(null);
      showNotice(`Payment receipt ${refNumber} was successfully removed.`);

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("tgsoft:payment-updated", { detail: { action: "remove", id: paymentToDelete.id } }));
        try {
          localStorage.setItem("tgsoft:last_payment_timestamp", String(Date.now()));
        } catch {}
      }

      await loadPayments();
    } catch (cause) {
      showDeleteError(cause instanceof Error ? cause.message : "Payment could not be removed.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 pt-4 pb-5 sm:px-6 lg:px-8">
      {/* Top Actions Row */}
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download CSV Report
        </button>
        <button
          type="button"
          onClick={() => { setError(null); setAddDialogOpen(true); }}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Payment
        </button>
      </div>

      {/* KPI Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Total Collected</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">{formatCurrency(totalCollected)}</p>
          <p className="mt-0.5 text-[11px] text-emerald-600 font-medium">{total} total transactions</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">UPI Payments</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">{formatCurrency(methodTotals.upi || 0)}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Instant digital collections</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Bank Transfer</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">{formatCurrency(methodTotals.bank_transfer || 0)}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">NEFT / RTGS / IMPS</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Cash / Other</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">{formatCurrency((methodTotals.cash || 0) + (methodTotals.other || 0))}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Cash desk & other approved</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <form onSubmit={applySearch} className="mb-4 grid gap-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <label className="relative sm:col-span-2">
          <span className="sr-only">Search payments</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Owner, business, reference or txn ID"
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </label>

        <label>
          <span className="sr-only">Filter by Owner</span>
          <select
            value={selectedOwner}
            onChange={(e) => setSelectedOwner(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
          >
            <option value="">All Owners</option>
            {owners.map((o) => (
              <option key={o.uid} value={o.uid}>{o.ownerName} ({o.shopId})</option>
            ))}
          </select>
        </label>

        <label>
          <span className="sr-only">Filter by Method</span>
          <select
            value={selectedMethod}
            onChange={(e) => setSelectedMethod(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
          >
            <option value="all">All Methods</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="other">Other</option>
          </select>
        </label>

        <label>
          <span className="sr-only">Filter by Status</span>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </select>
        </label>

        <button
          type="submit"
          className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
        >
          Apply Filters
        </button>
      </form>

      {/* Date Range Sub-Bar */}
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-xs text-slate-600">
        <span className="font-medium text-slate-700">Date Range:</span>
        <label className="flex items-center gap-1.5">
          <span>From:</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded border border-slate-200 px-2 py-1 text-xs"
          />
        </label>
        <label className="flex items-center gap-1.5">
          <span>To:</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded border border-slate-200 px-2 py-1 text-xs"
          />
        </label>
        {(fromDate || toDate) && (
          <button
            type="button"
            onClick={() => { setFromDate(""); setToDate(""); }}
            className="ml-auto text-[11px] font-semibold text-blue-700 underline"
          >
            Clear Dates
          </button>
        )}
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</div>}

      {/* Payments Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-800">Payment Directory</h3>
          <span className="text-[11px] text-slate-500">{total} transactions</span>
        </div>

        {loading ? (
          <div className="flex min-h-56 items-center justify-center"><Loading label="Loading payments" /></div>
        ) : payments.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  {["Receipt Ref", "Owner / Business", "Amount", "Method", "Txn / Ref ID", "Payment Date", "Status", "Actions"].map((heading) => (
                    <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono font-semibold text-blue-700">
                      {p.paymentReference}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/admin/owners/${encodeURIComponent(p.ownerUid)}`} className="font-semibold text-slate-900 hover:text-blue-700">
                        {p.ownerName}
                      </Link>
                      <p className="text-[10px] text-slate-500">{p.businessName} · {p.shopId}</p>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {formatCurrency(p.amount, p.currency)}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-700">
                      {methodLabels[p.paymentMethod] || p.paymentMethod}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      {p.transactionReference}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatDate(p.paymentDate)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        p.status === "completed"
                          ? "bg-emerald-50 text-emerald-700"
                          : p.status === "pending"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-rose-50 text-rose-700"
                      }`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailPayment(p)}
                          className="rounded border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="rounded border border-blue-100 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Receipt
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditDialog(p)}
                          className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-700 hover:bg-amber-100"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setPaymentToDelete(p);
                          }}
                          className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
              <ReceiptText className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-800">No payment records found</p>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              {query || selectedOwner || selectedMethod !== "all" || selectedStatus !== "all"
                ? "Try adjusting search terms or clearing active filters."
                : "Record verified manual subscriptions or service payments directly."}
            </p>
          </div>
        )}
      </section>

      {/* Add Payment Dialog */}
      {addDialogOpen && (
        <div className="fixed top-[76px] inset-x-0 bottom-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-4 sm:p-6" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="add-payment-title" className="my-auto max-h-[calc(100svh-108px)] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="add-payment-title" className="text-lg font-bold text-slate-900">Record Manual Payment</h3>
              <button
                type="button"
                onClick={() => setAddDialogOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddPayment} className="mt-4 space-y-4">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">Business Owner *</span>
                <select name="ownerUid" required className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <option value="">Select an Owner</option>
                  {owners.map((o) => (
                    <option key={o.uid} value={o.uid}>{o.ownerName} — {o.businessName} ({o.shopId})</option>
                  ))}
                </select>
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Amount (INR) *</span>
                  <input name="amount" type="number" step="0.01" min="1" max="10000000" required placeholder="e.g. 500" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Payment Date *</span>
                  <input name="paymentDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Payment Method *</span>
                  <select name="paymentMethod" required className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs">
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                    <option value="other">Other Approved Method</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Transaction / Reference ID *</span>
                  <input name="transactionReference" required minLength={3} maxLength={200} placeholder="e.g. UPI-12345678 or Cash Receipt #" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">Status</span>
                <select name="status" defaultValue="completed" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <option value="completed">Completed / Received</option>
                  <option value="pending">Pending Attestation</option>
                  <option value="failed">Failed / Void</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">Notes / Audit Remarks</span>
                <textarea name="notes" rows={2} maxLength={500} placeholder="Additional context, invoice number, or authorization details" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
              </label>

              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                <ShieldCheck className="mr-1.5 inline h-4 w-4 align-text-bottom text-amber-700" />
                Ensure you have verified receipt of funds before recording. The transaction reference will be audited with your Super Admin identity.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" disabled={saving} onClick={() => setAddDialogOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                  {saving && <Loading label="Saving" size="compact" />}
                  {saving ? "Saving…" : "Confirm & Record Payment"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Payment Details Dialog */}
      {detailPayment && (
        <div className="fixed top-[76px] inset-x-0 bottom-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-4 sm:p-6" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="detail-title" className="my-auto max-h-[calc(100svh-108px)] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 id="detail-title" className="text-base font-bold text-slate-900">Payment Details</h3>
                <p className="font-mono text-xs text-blue-700">{detailPayment.paymentReference}</p>
              </div>
              <button type="button" onClick={() => setDetailPayment(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Business Owner</dt>
                <dd className="font-semibold text-slate-900">{detailPayment.ownerName}</dd>
                <dd className="text-[11px] text-slate-500">{detailPayment.businessName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Shop ID</dt>
                <dd className="font-mono text-slate-800">{detailPayment.shopId}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Amount Paid</dt>
                <dd className="text-sm font-bold text-slate-900">{formatCurrency(detailPayment.amount, detailPayment.currency)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Payment Method</dt>
                <dd className="font-semibold capitalize text-slate-800">{methodLabels[detailPayment.paymentMethod]}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Transaction ID</dt>
                <dd className="font-mono text-slate-800">{detailPayment.transactionReference}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Payment Date</dt>
                <dd className="text-slate-800">{formatDate(detailPayment.paymentDate)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Recorded By</dt>
                <dd className="text-slate-800">{detailPayment.receivedByEmail || detailPayment.receivedByUid}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold capitalize text-emerald-700">{detailPayment.status}</dd>
              </div>
              {detailPayment.notes && (
                <div className="col-span-2 rounded-lg bg-slate-50 p-2.5">
                  <dt className="font-semibold text-slate-600">Notes / Remarks</dt>
                  <dd className="mt-1 text-slate-700">{detailPayment.notes}</dd>
                </div>
              )}
            </dl>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => {
                  const p = detailPayment;
                  setDetailPayment(null);
                  setReceiptPayment(p);
                }}
                className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                View Receipt
              </button>
              <button type="button" onClick={() => setDetailPayment(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                Close
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Payment Receipt Dialog */}
      {receiptPayment && (
        <div className="fixed top-[76px] inset-x-0 bottom-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 sm:p-6" role="presentation">
          <section
            id="tgsoft-receipt-printable"
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-title"
            className="my-auto max-h-[calc(100svh-108px)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="border-b border-dashed border-slate-300 pb-3 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
                <img
                  src="/tg%20logo.jpeg"
                  alt="TGSoft Logo"
                  className="h-full w-full object-contain"
                />
              </div>
              <h3 id="receipt-title" className="mt-2 text-base font-bold text-slate-900">TGSoft Platform Receipt</h3>
              <p className="mt-1 font-mono text-xs font-bold text-blue-800">{receiptPayment.paymentReference}</p>
            </div>

            <div className="my-4 space-y-2.5 text-xs text-slate-700">
              <div className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-slate-500">Received From:</span>
                <span className="text-right font-semibold text-slate-900 break-words">{receiptPayment.ownerName || "—"}</span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-slate-500">Business / Shop:</span>
                <span className="text-right font-medium text-slate-800 break-words">{receiptPayment.businessName || "—"}</span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-slate-500">Payment Date:</span>
                <span className="text-right text-slate-800">{formatDateTime(receiptPayment.paymentDate)}</span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-slate-500">Payment Method:</span>
                <span className="text-right capitalize text-slate-800">{methodLabels[receiptPayment.paymentMethod] || receiptPayment.paymentMethod}</span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-slate-500">Transaction ID:</span>
                <span className="text-right font-mono text-slate-800 break-all">{receiptPayment.transactionReference || "—"}</span>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-2.5 text-sm font-bold text-slate-900">
                <span>Amount Paid:</span>
                <span className="text-right text-emerald-700">{formatCurrency(receiptPayment.amount, receiptPayment.currency)}</span>
              </div>
              <div className="flex items-start justify-between gap-4 text-[11px]">
                <span className="shrink-0 text-slate-500">Authorized Attestation:</span>
                <span className="text-right text-slate-600 break-all">{receiptPayment.receivedByEmail || receiptPayment.receivedByUid || "—"}</span>
              </div>
            </div>

            {downloadPdfError && (
              <div role="alert" className="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">
                {downloadPdfError}
              </div>
            )}

            <div className="receipt-no-print flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Print Voucher
              </button>
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => handleDownloadReceiptPdf(receiptPayment)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingPdf ? "Generating PDF…" : "Download"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setReceiptPayment(null);
                  setDownloadPdfError(null);
                }}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Remove Payment Confirmation Dialog */}
      {paymentToDelete && (
        <div className="fixed top-[76px] inset-x-0 bottom-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 sm:p-6" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="remove-payment-title" className="my-auto max-h-[calc(100svh-108px)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <h3 id="remove-payment-title" className="text-base font-bold text-slate-900">
              Confirm Payment Removal
            </h3>
            <p className="mt-2 text-xs leading-5 text-slate-600">
              Are you sure you want to remove payment receipt{" "}
              <strong className="font-mono text-blue-700">{paymentToDelete.paymentReference}</strong>{" "}
              amounting to <strong>{formatCurrency(paymentToDelete.amount, paymentToDelete.currency)}</strong>{" "}
              for <strong>{paymentToDelete.ownerName}</strong>?
            </p>
            <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[11px] leading-4 text-amber-800">
              This payment will be immediately excluded from collection totals, dashboard revenue, and the payment directory.
            </p>
            {deleteError && (
              <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                {deleteError}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setPaymentToDelete(null);
                  setDeleteError(null);
                }}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeletePayment}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? "Removing…" : "Confirm Remove"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Payment Dialog */}
      {editPayment && (
        <div className="fixed top-[76px] inset-x-0 bottom-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 sm:p-6" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="edit-payment-title" className="my-auto max-h-[calc(100svh-108px)] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 id="edit-payment-title" className="text-base font-bold text-slate-900">
                  Edit Payment Record
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">Update payment details and reconciliation status</p>
              </div>
              <button
                type="button"
                onClick={() => setEditPayment(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Protected Information Banner */}
            <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-slate-700">
              <div className="flex items-center justify-between font-mono">
                <span className="font-semibold text-blue-900">Receipt No: {editPayment.paymentReference}</span>
                <span className="text-[11px] text-slate-500">ID: {editPayment.id.slice(0, 12)}…</span>
              </div>
              <p className="mt-1 text-slate-600">
                <strong>{editPayment.ownerName}</strong> · {editPayment.businessName} ({editPayment.shopId})
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Created: {formatDateTime(editPayment.createdAt)} · Received by: {editPayment.receivedByEmail || editPayment.receivedByUid}
              </p>
              <p className="mt-1 text-[10px] font-medium text-blue-700">
                🔒 Receipt number, Owner UID, and Shop ID are locked to preserve audit integrity.
              </p>
            </div>

            {editError && (
              <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                {editError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-amount" className="block text-xs font-semibold text-slate-700">
                    Amount ({editPayment.currency || "INR"}) *
                  </label>
                  <input
                    id="edit-amount"
                    type="number"
                    step="0.01"
                    min="1"
                    max="10000000"
                    required
                    value={editForm.amount ?? ""}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="edit-status" className="block text-xs font-semibold text-slate-700">
                    Status *
                  </label>
                  <select
                    id="edit-status"
                    value={editForm.status || "completed"}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, status: e.target.value as PaymentStatus }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="completed">Received / Completed</option>
                    <option value="pending">Pending Verification</option>
                    <option value="failed">Failed / Rejected</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-method" className="block text-xs font-semibold text-slate-700">
                    Payment Method *
                  </label>
                  <select
                    id="edit-method"
                    value={editForm.paymentMethod || "cash"}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, paymentMethod: e.target.value as PaymentMethod }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-date" className="block text-xs font-semibold text-slate-700">
                    Payment Date *
                  </label>
                  <input
                    id="edit-date"
                    type="date"
                    required
                    value={typeof editForm.paymentDate === "string" ? editForm.paymentDate : ""}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, paymentDate: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-txn" className="block text-xs font-semibold text-slate-700">
                  Transaction / Reference ID *
                </label>
                <input
                  id="edit-txn"
                  type="text"
                  required
                  value={editForm.transactionReference ?? ""}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, transactionReference: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none"
                  placeholder="UPI reference, Cheque number, or cash receipt ID"
                />
              </div>

              <div>
                <label htmlFor="edit-notes" className="block text-xs font-semibold text-slate-700">
                  Notes / Description
                </label>
                <textarea
                  id="edit-notes"
                  rows={3}
                  value={editForm.notes ?? ""}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, notes: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  placeholder="Additional payment details, notes, or bank info..."
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={editing}
                  onClick={() => setEditPayment(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
                >
                  {editing ? "Saving Changes…" : "Save Changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

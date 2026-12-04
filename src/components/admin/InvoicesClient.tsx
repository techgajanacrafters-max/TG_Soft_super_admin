"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loading } from "@/components/ui/Loading";
import Link from "next/link";
import {
  Building2,
  Calendar,
  Check,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Store,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import type {
  InvoiceRecord,
  InvoiceSource,
  BillType,
  InvoicePaymentStatus,
  OwnerInvoiceSummary,
} from "@/lib/invoices/schema";
import { calculateInvoiceTotals } from "@/lib/invoices/schema";
import { downloadInvoicePdf } from "@/lib/invoices/invoice-pdf";
import { getWhatsAppShareDetails } from "@/lib/invoices/whatsapp";
import type { SubscriptionPlanSlot } from "@/lib/subscription-plans/schema";

interface CreateItemRow {
  productName: string;
  quantity: number;
  sellingPrice: number;
  discount: number;
}

export function InvoicesClient() {
  // Data states
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [owners, setOwners] = useState<OwnerInvoiceSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [adminCount, setAdminCount] = useState(0);
  const [ownerCount, setOwnerCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [pageCount, setPageCount] = useState(1);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters (Requirement: billType filter completely removed)
  const [source, setSource] = useState<InvoiceSource>("all");
  const [selectedOwnerUid, setSelectedOwnerUid] = useState<string>("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Section reference for smooth scroll
  const ownerBrowsingRef = useRef<HTMLDivElement | null>(null);

  // Modals
  const [detailInvoice, setDetailInvoice] = useState<InvoiceRecord | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);
  const [invoiceToDelete, setInvoiceToDelete] = useState<InvoiceRecord | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState(false);
  const [deleteInvoiceError, setDeleteInvoiceError] = useState<string | null>(null);

  // Subscription Plans
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlanSlot[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [fetchingPlans, setFetchingPlans] = useState(false);
  const [fetchingOwner, setFetchingOwner] = useState(false);

  // Create Invoice Form State
  const [createOwnerUid, setCreateOwnerUid] = useState("");
  const [createCustomerName, setCreateCustomerName] = useState("");
  const [createCustomerPhone, setCreateCustomerPhone] = useState("");
  const [createCustomerEmail, setCreateCustomerEmail] = useState("");
  const [createCustomerAddress, setCreateCustomerAddress] = useState("");
  const [createDate, setCreateDate] = useState(new Date().toISOString().slice(0, 10));
  const [createDueDate, setCreateDueDate] = useState("");
  const [createPaymentMethod, setCreatePaymentMethod] = useState("Cash");
  const [createPaymentStatus, setCreatePaymentStatus] = useState<InvoicePaymentStatus>("completed");
  const [createGstRate, setCreateGstRate] = useState(0);
  const [createNotes, setCreateNotes] = useState("");
  const [createItems, setCreateItems] = useState<CreateItemRow[]>([]);
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Auto-dismiss timers (maximum 3000 ms)
  const noticeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const errorTimerRef = useRef<NodeJS.Timeout | null>(null);
  const createErrorTimerRef = useRef<NodeJS.Timeout | null>(null);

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

  const showCreateError = useCallback((msg: string | null) => {
    if (createErrorTimerRef.current) clearTimeout(createErrorTimerRef.current);
    setCreateError(msg);
    if (msg) {
      createErrorTimerRef.current = setTimeout(() => {
        setCreateError(null);
        createErrorTimerRef.current = null;
      }, 3000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      if (createErrorTimerRef.current) clearTimeout(createErrorTimerRef.current);
    };
  }, []);

  // Fetch subscription plans on load
  useEffect(() => {
    async function loadPlans() {
      setFetchingPlans(true);
      try {
        const res = await fetch("/api/admin/subscription-plans", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && Array.isArray(data.plans)) {
          const activePlans = data.plans.filter(
            (p: SubscriptionPlanSlot) => p.configured && p.active && p.priceAmount !== null,
          );
          setSubscriptionPlans(activePlans);
        }
      } catch (err) {
        console.error("Failed to load subscription plans:", err);
      } finally {
        setFetchingPlans(false);
      }
    }
    void loadPlans();
  }, []);

  // Fetch Invoices
  const fetchInvoices = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);

    const params = new URLSearchParams({
      source,
      ownerUid: selectedOwnerUid,
      q: query,
      billType: "all",
      paymentStatus,
      fromDate,
      toDate,
      page: String(page),
      pageSize: String(pageSize),
    });

    try {
      const res = await fetch(`/api/admin/invoices?${params}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load invoices.");

      setInvoices(data.invoices || []);
      setTotal(data.total || 0);
      setTotalAmount(data.totalAmount || 0);
      setAdminCount(data.adminInvoicesCount || 0);
      setOwnerCount(data.ownerInvoicesCount || 0);
      setPageCount(data.pageCount || 1);
      if (data.owners) setOwners(data.owners);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to load invoices.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fromDate, page, pageSize, paymentStatus, query, selectedOwnerUid, showError, source, toDate]);

  useEffect(() => {
    void fetchInvoices();
  }, [fetchInvoices]);

  // Selected owner object
  const currentSelectedOwner = useMemo(() => {
    if (!selectedOwnerUid) return null;
    return owners.find((o) => o.uid === selectedOwnerUid) || null;
  }, [owners, selectedOwnerUid]);

  // Form calculated totals
  const liveTotals = useMemo(() => {
    return calculateInvoiceTotals(createItems, 0, createGstRate);
  }, [createItems, createGstRate]);

  // Owner selection in Create Invoice -> auto-populate owner details
  const handleOwnerChange = useCallback(async (uid: string) => {
    setCreateOwnerUid(uid);
    if (!uid) {
      setCreateCustomerName("");
      setCreateCustomerPhone("");
      setCreateCustomerEmail("");
      setCreateCustomerAddress("");
      return;
    }

    // Auto-populate immediately from local owners cache if available
    const localOwner = owners.find((o) => o.uid === uid);
    if (localOwner) {
      if (localOwner.ownerName) setCreateCustomerName(localOwner.ownerName);
      if (localOwner.mobileNumber) setCreateCustomerPhone(localOwner.mobileNumber);
      if (localOwner.email) setCreateCustomerEmail(localOwner.email);
      if (localOwner.address) setCreateCustomerAddress(localOwner.address);
    }

    setFetchingOwner(true);
    showCreateError(null);
    try {
      const res = await fetch(`/api/admin/owners/${encodeURIComponent(uid)}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.owner) {
        setCreateCustomerName(data.owner.ownerName || localOwner?.ownerName || "");
        setCreateCustomerPhone(data.owner.mobileNumber || localOwner?.mobileNumber || "");
        setCreateCustomerEmail(data.owner.email || localOwner?.email || "");
        setCreateCustomerAddress(data.owner.address || localOwner?.address || "");
      } else if (!localOwner) {
        showCreateError("Failed to fetch owner profile details.");
      }
    } catch (err) {
      console.error("Failed to fetch owner details:", err);
      if (!localOwner) {
        showCreateError("Network error while loading owner profile.");
      }
    } finally {
      setFetchingOwner(false);
    }
  }, [owners, showCreateError]);

  // Plan selection in Create Invoice -> auto set item and amount
  const handlePlanChange = useCallback((planId: string) => {
    setSelectedPlanId(planId);
    const plan = subscriptionPlans.find((p) => p.id === planId);
    if (plan && plan.priceAmount !== null) {
      const duration = plan.durationDays ? ` (${plan.durationDays} Days)` : "";
      setCreateItems([
        {
          productName: `${plan.name}${duration}`,
          quantity: 1,
          sellingPrice: plan.priceAmount,
          discount: 0,
        },
      ]);
    } else {
      setCreateItems([]);
    }
  }, [subscriptionPlans]);

  // Actions
  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQuery(search.trim());
  }

  function handleClearFilters() {
    setSource("all");
    setSelectedOwnerUid("");
    setSearch("");
    setQuery("");
    setPaymentStatus("all");
    setFromDate("");
    setToDate("");
    setPage(1);
  }

  // Three-button navigation handlers
  function handleSelectAllInvoices() {
    setSource("all");
    setSelectedOwnerUid(""); // Automatically clear owner filter
    setPage(1);
  }

  function handleSelectAdminInvoices() {
    setSource("admin");
    setSelectedOwnerUid(""); // Automatically clear owner filter
    setPage(1);
  }

  function handleSelectOwnerInvoices() {
    setSource("owner");
    // Do NOT automatically apply an owner filter before user selects an owner
    setPage(1);
    ownerBrowsingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleSelectOwnerCard(ownerUid: string) {
    setPage(1);
    if (selectedOwnerUid === ownerUid) {
      setSelectedOwnerUid(""); // Toggle off
    } else {
      setSelectedOwnerUid(ownerUid);
    }
  }

  async function handleDownloadPdf(invoice: InvoiceRecord) {
    setDownloadingPdfId(invoice.id);
    try {
      await downloadInvoicePdf(invoice);
    } catch (err) {
      console.error("PDF download failed:", err);
      showError("Failed to generate or download invoice PDF.");
    } finally {
      setDownloadingPdfId(null);
    }
  }

  function handleWhatsAppShare(invoice: InvoiceRecord) {
    const { url, hasValidPhone } = getWhatsAppShareDetails(invoice);
    if (!hasValidPhone) {
      alert("Note: This customer phone number may be incomplete. WhatsApp will open allowing you to select or confirm the recipient.");
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  // Open Create Invoice Modal
  function handleOpenCreateModal() {
    showCreateError(null);
    setCreateDialogOpen(true);
    if (selectedOwnerUid) {
      void handleOwnerChange(selectedOwnerUid);
    }
  }

  // Submit Create Invoice
  async function handleCreateInvoiceSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateSaving(true);
    showCreateError(null);

    // Validation
    if (!createOwnerUid) {
      showCreateError("Please select a Business Owner.");
      setCreateSaving(false);
      return;
    }
    if (fetchingOwner) {
      showCreateError("Please wait for owner profile to finish loading.");
      setCreateSaving(false);
      return;
    }
    if (!selectedPlanId) {
      showCreateError("Please select a Subscription Plan.");
      setCreateSaving(false);
      return;
    }
    if (!createCustomerName.trim()) {
      showCreateError("Owner name is required.");
      setCreateSaving(false);
      return;
    }
    if (!createCustomerPhone.trim()) {
      showCreateError("Mobile number is required.");
      setCreateSaving(false);
      return;
    }

    const selectedPlan = subscriptionPlans.find((p) => p.id === selectedPlanId);
    if (!selectedPlan || selectedPlan.priceAmount === null) {
      showCreateError("Selected subscription plan is not configured properly.");
      setCreateSaving(false);
      return;
    }

    const duration = selectedPlan.durationDays ? ` (${selectedPlan.durationDays} Days)` : "";
    const items = [
      {
        productName: `${selectedPlan.name}${duration}`,
        quantity: 1,
        sellingPrice: selectedPlan.priceAmount,
        discount: 0,
      },
    ];

    try {
      const payload = {
        ownerUid: createOwnerUid,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        customerName: createCustomerName.trim(),
        customerPhone: createCustomerPhone.trim(),
        customerEmail: createCustomerEmail.trim() || undefined,
        customerAddress: createCustomerAddress.trim() || undefined,
        date: createDate ? new Date(createDate).toISOString() : undefined,
        dueDate: createDueDate ? new Date(createDueDate).toISOString() : undefined,
        billType: "b2c" as BillType,
        paymentMethod: createPaymentMethod,
        paymentStatus: createPaymentStatus,
        discount: 0,
        gst: createGstRate,
        notes: createNotes.trim() || undefined,
        items,
      };

      const res = await fetch("/api/admin/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create invoice.");
      }

      showNotice(`Invoice ${data.invoice?.invoiceNumber || ""} created successfully.`);
      setCreateDialogOpen(false);
      // Reset form
      setCreateOwnerUid("");
      setSelectedPlanId("");
      setCreateCustomerName("");
      setCreateCustomerPhone("");
      setCreateCustomerEmail("");
      setCreateCustomerAddress("");
      setCreateGstRate(0);
      setCreateNotes("");
      setCreateItems([]);
      await fetchInvoices(true);
    } catch (err) {
      showCreateError(err instanceof Error ? err.message : "Failed to create invoice.");
    } finally {
      setCreateSaving(false);
    }
  }

  // Remove Admin Invoice Handler
  async function handleDeleteInvoice() {
    if (!invoiceToDelete) return;
    setDeletingInvoice(true);
    setDeleteInvoiceError(null);
    try {
      const res = await fetch(`/api/admin/invoices/${encodeURIComponent(invoiceToDelete.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to remove invoice.");
      }
      showNotice(`Invoice ${invoiceToDelete.invoiceNumber} removed successfully.`);
      setInvoiceToDelete(null);
      await fetchInvoices(true);
    } catch (err) {
      setDeleteInvoiceError(err instanceof Error ? err.message : "Failed to remove invoice.");
    } finally {
      setDeletingInvoice(false);
    }
  }

  function formatCurrency(val: number) {
    return (Number(val) || 0).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });
  }

  function formatDate(val?: string | null) {
    if (!val) return "—";
    const d = new Date(val);
    return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN");
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 pt-4 pb-6 sm:px-6 lg:px-8">
      {/* Top Action Row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* Source Navigation Pills */}
        <div className="flex flex-wrap items-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={handleSelectAllInvoices}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              source === "all"
                ? "bg-teal-700 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            All Invoices ({ownerCount})
          </button>
          <button
            type="button"
            onClick={handleSelectOwnerInvoices}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              source === "owner"
                ? "bg-teal-700 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Owner Invoices ({selectedOwnerUid && currentSelectedOwner ? currentSelectedOwner.invoiceCount : ownerCount})
          </button>
          <button
            type="button"
            onClick={handleSelectAdminInvoices}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              source === "admin"
                ? "bg-teal-700 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Admin Invoices ({adminCount})
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void fetchInvoices(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-teal-600" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            <span>Create Invoice</span>
          </button>
        </div>
      </div>

      {/* Owner-wise Browsing Carousel / Selector (Visible ONLY when source === "owner") */}
      {source === "owner" && (
        <>
          <div ref={ownerBrowsingRef} className="mb-4 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Store className="h-4 w-4 text-teal-700" />
                <h3 className="text-xs font-bold text-slate-900">Owner-wise Invoice Browsing</h3>
                <span className="text-[11px] text-slate-500">Select an owner to view their dedicated invoices</span>
              </div>
              {selectedOwnerUid && (
                <button
                  type="button"
                  onClick={() => { setSelectedOwnerUid(""); setPage(1); }}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 hover:underline"
                >
                  Clear Owner Filter (Show All)
                </button>
              )}
            </div>

            {/* Owners Horizontal Scroll Cards */}
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {owners.map((owner) => {
                const isSelected = selectedOwnerUid === owner.uid;
                return (
                  <button
                    key={owner.uid}
                    type="button"
                    onClick={() => handleSelectOwnerCard(owner.uid)}
                    className={`flex shrink-0 items-center gap-3 rounded-lg border p-2.5 text-left transition ${
                      isSelected
                        ? "border-teal-600 bg-teal-50/70 shadow-xs ring-2 ring-teal-600"
                        : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white"
                    }`}
                  >
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isSelected ? "bg-teal-700 text-white" : "bg-white text-slate-700 border border-slate-200"}`}>
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-[130px] max-w-[200px]">
                      <p className="truncate text-xs font-bold text-slate-900">{owner.businessName || "Unnamed Business"}</p>
                      <p className="truncate text-[10px] text-slate-500">{owner.ownerName} · {owner.shopId}</p>
                      <p className="mt-0.5 text-[11px] font-semibold text-teal-800">
                        {owner.invoiceCount} {owner.invoiceCount === 1 ? "invoice" : "invoices"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Owner Notice Banner */}
          {currentSelectedOwner && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50/80 px-4 py-2 text-xs text-teal-900">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-teal-600" />
                <span>
                  Showing invoices for: <strong>{currentSelectedOwner.businessName}</strong> ({currentSelectedOwner.ownerName} · Shop ID: {currentSelectedOwner.shopId})
                </span>
              </div>
              <button
                type="button"
                onClick={() => { setSelectedOwnerUid(""); setPage(1); }}
                className="font-semibold text-teal-800 underline hover:text-teal-950"
              >
                Show All Owners
              </button>
            </div>
          )}
        </>
      )}

      {/* Search and Filters Bar (Clean Single Row on Desktop, Responsive Wrap) */}
      <form
        onSubmit={handleSearchSubmit}
        className="mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs"
      >
        <div className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search invoices</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Invoice No, Customer, Phone..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
          />
        </div>

        <div className="w-full sm:w-44">
          <span className="sr-only">Payment Status</span>
          <select
            value={paymentStatus}
            onChange={(e) => { setPaymentStatus(e.target.value); setPage(1); }}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed / Paid</option>
            <option value="pending">Pending / Unpaid</option>
          </select>
        </div>

        <div className="flex w-full items-center gap-1.5 sm:w-auto">
          <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5">
            <span className="text-[11px] font-medium text-slate-500">From:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
              className="border-none bg-transparent text-xs text-slate-700 outline-none"
              title="From date"
            />
          </div>
          <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5">
            <span className="text-[11px] font-medium text-slate-500">To:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1); }}
              className="border-none bg-transparent text-xs text-slate-700 outline-none"
              title="To date"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="submit"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white shadow-xs hover:bg-teal-800 transition"
          >
            Filter
          </button>
          {(query || paymentStatus !== "all" || fromDate || toDate || selectedOwnerUid || source !== "all") && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
              title="Clear all filters"
            >
              Reset
            </button>
          )}
        </div>
      </form>

      {/* Notifications */}
      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{notice}</div>}

      {/* Invoices Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-800">Invoices Directory</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
              {total} total
            </span>
          </div>
          <p className="text-xs font-bold text-teal-800">
            Total Billed: {formatCurrency(totalAmount)}
          </p>
        </div>

        {loading ? (
          <div className="flex min-h-56 items-center justify-center">
            <Loading label="Loading invoices…" />
          </div>
        ) : invoices.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
            <FileText className="h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No invoices found</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {query || selectedOwnerUid || paymentStatus !== "all"
                ? "Try adjusting your search query or filters."
                : "Create an invoice using the '+ Create Invoice' button."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice No</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Business / Owner</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Creator</th>
                  <th className="px-4 py-3 font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => {
                  const isAdmin = inv.createdBy === "super_admin";
                  const isPaid = inv.paymentStatus === "completed" || inv.paymentStatus === "paid";
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      {/* Invoice No */}
                      <td className="px-4 py-3 font-mono font-bold text-teal-800">
                        {inv.invoiceNumber}
                      </td>

                      {/* Date */}
                      <td className="px-4 py-3 text-slate-600">
                        {formatDate(inv.date)}
                      </td>

                      {/* Business & Shop */}
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{inv.businessName}</p>
                        <p className="text-[10px] text-slate-500">{inv.ownerName} · {inv.shopId}</p>
                      </td>

                      {/* Customer */}
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{inv.customerName}</p>
                        <p className="font-mono text-[10px] text-slate-500">{inv.customerPhone}</p>
                      </td>

                      {/* Creator Badge */}
                      <td className="px-4 py-3">
                        {isAdmin ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                            <ShieldCheck className="h-3 w-3" />
                            Admin Created
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            <Store className="h-3 w-3" />
                            Owner Created
                          </span>
                        )}
                      </td>

                      {/* Amount */}
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {formatCurrency(inv.grandTotal)}
                      </td>

                      {/* Payment Status */}
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                          isPaid ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                        }`}>
                          {inv.paymentStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailInvoice(inv)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            title="View Details"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Details</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWhatsAppShare(inv)}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                            title="Share on WhatsApp"
                          >
                            <MessageCircle className="h-3 w-3" />
                            <span>WhatsApp</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingPdfId === inv.id}
                            onClick={() => void handleDownloadPdf(inv)}
                            className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                            title="Download PDF"
                          >
                            <Download className="h-3 w-3" />
                            <span>{downloadingPdfId === inv.id ? "…" : "PDF"}</span>
                          </button>
                          {source === "admin" && isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteInvoiceError(null);
                                setInvoiceToDelete(inv);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                              title="Remove Admin Invoice"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {!loading && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <p>
              Showing {invoices.length} of {total} records (Page {page} of {pageCount})
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pageCount}
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Invoice Details Dialog */}
      {detailInvoice && (
        <div className="fixed top-[76px] inset-x-0 bottom-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 sm:p-6" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-details-title"
            className="my-auto max-h-[calc(100svh-108px)] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 id="invoice-details-title" className="text-base font-bold text-slate-900">
                    Invoice {detailInvoice.invoiceNumber}
                  </h3>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    detailInvoice.billType === "b2b" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"
                  }`}>
                    {detailInvoice.billType === "b2b" ? "Tax Invoice (B2B)" : "Retail Invoice (B2C)"}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    detailInvoice.createdBy === "super_admin" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"
                  }`}>
                    {detailInvoice.createdBy === "super_admin" ? "Super Admin" : "Business Owner"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Date: {formatDate(detailInvoice.date)} · Recorded on TGSoft Central Ledger
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailInvoice(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Business & Customer Grid */}
            <div className="my-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Business / Issuer</p>
                <p className="mt-1 font-bold text-slate-900">{detailInvoice.businessName}</p>
                <p className="text-slate-600">Proprietor: {detailInvoice.ownerName}</p>
                <p className="font-mono text-[11px] text-slate-500">Shop ID: {detailInvoice.shopId}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Customer Details</p>
                <p className="mt-1 font-bold text-slate-900">{detailInvoice.customerName}</p>
                <p className="font-mono text-slate-600">Phone: {detailInvoice.customerPhone}</p>
                {detailInvoice.customerEmail && <p className="text-slate-500">Email: {detailInvoice.customerEmail}</p>}
                {detailInvoice.customerAddress && <p className="text-slate-500">Address: {detailInvoice.customerAddress}</p>}
                {detailInvoice.gstNumber && <p className="font-mono font-bold text-purple-700">GSTIN: {detailInvoice.gstNumber}</p>}
                {detailInvoice.panNumber && <p className="font-mono text-slate-600">PAN: {detailInvoice.panNumber}</p>}
              </div>
            </div>

            {/* Line Items Table */}
            <div className="my-4 overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Item Description</th>
                    <th className="px-3 py-2 text-center">Qty</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Disc</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailInvoice.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium text-slate-900">{it.productName}</td>
                      <td className="px-3 py-2 text-center text-slate-700">{it.quantity}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{formatCurrency(it.sellingPrice)}</td>
                      <td className="px-3 py-2 text-right text-slate-500">{it.discount > 0 ? formatCurrency(it.discount) : "—"}</td>
                      <td className="px-3 py-2 text-right font-bold text-slate-900">{formatCurrency(it.total || it.quantity * it.sellingPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial Summary */}
            <div className="my-4 flex flex-col items-end space-y-1.5 border-t border-slate-100 pt-3 text-xs">
              <div className="flex w-64 justify-between text-slate-600">
                <span>Subtotal:</span>
                <span>{formatCurrency(detailInvoice.subtotal)}</span>
              </div>
              {detailInvoice.totalDiscount > 0 && (
                <div className="flex w-64 justify-between text-emerald-700 font-medium">
                  <span>Total Discount:</span>
                  <span>- {formatCurrency(detailInvoice.totalDiscount)}</span>
                </div>
              )}
              {detailInvoice.gst > 0 && (
                <div className="flex w-64 justify-between text-slate-600">
                  <span>GST ({detailInvoice.gst}%):</span>
                  <span>+ {formatCurrency(detailInvoice.totalGst)}</span>
                </div>
              )}
              <div className="flex w-64 justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                <span>Grand Total:</span>
                <span className="text-teal-800">{formatCurrency(detailInvoice.grandTotal)}</span>
              </div>
            </div>

            {/* Payment & Metadata */}
            <div className="my-3 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
              <p><strong>Payment Method:</strong> {detailInvoice.paymentMethod} · <strong>Status:</strong> {detailInvoice.paymentStatus.toUpperCase()}</p>
              {detailInvoice.notes && <p><strong>Notes:</strong> {detailInvoice.notes}</p>}
              <p className="text-[10px] text-slate-400">Created: {new Date(detailInvoice.createdAt).toLocaleString("en-IN")}</p>
            </div>

            {/* Modal Actions */}
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => handleWhatsAppShare(detailInvoice)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp Share</span>
              </button>
              <button
                type="button"
                disabled={downloadingPdfId === detailInvoice.id}
                onClick={() => void handleDownloadPdf(detailInvoice)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>{downloadingPdfId === detailInvoice.id ? "Generating PDF…" : "Download PDF"}</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailInvoice(null)}
                className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900"
              >
                Done
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Admin Create Invoice Modal (Opens Strictly Below 76px Navbar, Plan-Driven, Auto-Populated) */}
      {createDialogOpen && (
        <div
          className="fixed top-[76px] inset-x-0 bottom-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 sm:p-6"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-invoice-title"
            className="my-auto max-h-[calc(100svh-108px)] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 id="create-invoice-title" className="text-base font-bold text-slate-900">
                  Create Invoice for Business Owner
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Super Admin centralized billing. Associated with the selected business owner.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateDialogOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateInvoiceSubmit} className="mt-4 space-y-4">
              {/* Section 1: Business Owner Selection & Profile Details */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="create-owner" className="block text-xs font-bold text-slate-800">
                      Select Business Owner *
                    </label>
                    {fetchingOwner && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
                        <Loading label="Loading profile…" size="compact" />
                      </span>
                    )}
                  </div>
                  <select
                    id="create-owner"
                    required
                    value={createOwnerUid}
                    onChange={(e) => void handleOwnerChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="">-- Choose Business Owner --</option>
                    {owners.map((o) => (
                      <option key={o.uid} value={o.uid}>
                        {o.businessName} ({o.ownerName} · Shop ID: {o.shopId})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Auto-populated Owner Fields */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-1">
                  <div>
                    <label htmlFor="create-cust-name" className="block text-[11px] font-semibold text-slate-600">
                      Owner Name *
                    </label>
                    <input
                      id="create-cust-name"
                      required
                      value={createCustomerName}
                      onChange={(e) => setCreateCustomerName(e.target.value)}
                      placeholder={fetchingOwner ? "Loading owner name…" : "Owner name"}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="create-cust-phone" className="block text-[11px] font-semibold text-slate-600">
                      Mobile Number (WhatsApp) *
                    </label>
                    <input
                      id="create-cust-phone"
                      required
                      value={createCustomerPhone}
                      onChange={(e) => setCreateCustomerPhone(e.target.value)}
                      placeholder={fetchingOwner ? "Loading phone…" : "e.g. 9876543210"}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="create-cust-email" className="block text-[11px] font-semibold text-slate-600">
                      Email
                    </label>
                    <input
                      id="create-cust-email"
                      type="email"
                      value={createCustomerEmail}
                      onChange={(e) => setCreateCustomerEmail(e.target.value)}
                      placeholder={fetchingOwner ? "Loading email…" : "e.g. owner@example.com"}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="create-cust-address" className="block text-[11px] font-semibold text-slate-600">
                      Address
                    </label>
                    <input
                      id="create-cust-address"
                      value={createCustomerAddress}
                      onChange={(e) => setCreateCustomerAddress(e.target.value)}
                      placeholder={fetchingOwner ? "Loading address…" : "Owner / Shop Address"}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Subscription Plan Dropdown */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="create-plan" className="block text-xs font-bold text-slate-800">
                    Select Subscription Plan *
                  </label>
                  {fetchingPlans && (
                    <span className="text-[11px] text-slate-500">Loading plans…</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    id="create-plan"
                    required
                    value={selectedPlanId}
                    onChange={(e) => handlePlanChange(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="">-- Choose Subscription Plan --</option>
                    {subscriptionPlans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name} — ₹{plan.priceAmount ?? 0} ({plan.durationDays ?? 30} Days validity)
                      </option>
                    ))}
                  </select>
                  {selectedPlanId && (
                    <button
                      type="button"
                      onClick={() => handlePlanChange("")}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      title="Clear selected plan"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Selected Plan Details Badge */}
                {selectedPlanId && (() => {
                  const plan = subscriptionPlans.find((p) => p.id === selectedPlanId);
                  if (!plan) return null;
                  return (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between rounded-lg bg-teal-50 border border-teal-200 p-2.5 text-xs text-teal-900">
                      <div className="flex items-center gap-2">
                        <Store className="h-4 w-4 text-teal-700" />
                        <span className="font-bold">{plan.name}</span>
                        <span className="text-teal-700">· {plan.durationDays} Days Duration</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-teal-800">₹{plan.priceAmount?.toFixed(2)}</span>
                        <button
                          type="button"
                          onClick={() => handlePlanChange("")}
                          className="rounded p-0.5 text-teal-700 hover:bg-teal-100 hover:text-teal-900"
                          title="Clear selected plan"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Section 3: Billing Dates & Payment */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="create-date" className="block text-xs font-semibold text-slate-700">
                    Invoice Date *
                  </label>
                  <input
                    id="create-date"
                    type="date"
                    required
                    value={createDate}
                    onChange={(e) => setCreateDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="create-due-date" className="block text-xs font-semibold text-slate-700">
                    Due Date (Optional)
                  </label>
                  <input
                    id="create-due-date"
                    type="date"
                    value={createDueDate}
                    onChange={(e) => setCreateDueDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="create-pay-method" className="block text-xs font-semibold text-slate-700">
                    Payment Mode
                  </label>
                  <select
                    id="create-pay-method"
                    value={createPaymentMethod}
                    onChange={(e) => setCreatePaymentMethod(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Credit">Credit</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="create-pay-status" className="block text-xs font-semibold text-slate-700">
                    Payment Status
                  </label>
                  <select
                    id="create-pay-status"
                    value={createPaymentStatus}
                    onChange={(e) => setCreatePaymentStatus(e.target.value as InvoicePaymentStatus)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                  >
                    <option value="completed">Completed / Paid</option>
                    <option value="pending">Pending / Unpaid</option>
                  </select>
                </div>
              </div>

              {/* Section 4: GST & Notes & Calculated Summary */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-3">
                  <div>
                    <label htmlFor="create-gst-rate" className="block text-xs font-semibold text-slate-700">
                      GST Rate (%)
                    </label>
                    <select
                      id="create-gst-rate"
                      value={createGstRate}
                      onChange={(e) => setCreateGstRate(parseFloat(e.target.value) || 0)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                    >
                      <option value="0">0% (Nil)</option>
                      <option value="5">5% GST</option>
                      <option value="12">12% GST</option>
                      <option value="18">18% GST</option>
                      <option value="28">28% GST</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="create-notes" className="block text-xs font-semibold text-slate-700">
                      Notes / Remarks (Optional)
                    </label>
                    <textarea
                      id="create-notes"
                      rows={2}
                      value={createNotes}
                      onChange={(e) => setCreateNotes(e.target.value)}
                      placeholder="Additional notes or payment reference..."
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                </div>

                {/* Live Totals Card */}
                <div className="flex flex-col justify-between rounded-xl border border-teal-200 bg-teal-50/50 p-4">
                  <h4 className="text-xs font-bold text-teal-900">Calculated Invoice Summary</h4>
                  <div className="my-2 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal:</span>
                      <span>₹{liveTotals.subtotal.toFixed(2)}</span>
                    </div>
                    {createGstRate > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>GST ({createGstRate}%):</span>
                        <span>+ ₹{liveTotals.totalGst.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-teal-200 pt-2 text-sm font-bold text-teal-950">
                      <span>Grand Total:</span>
                      <span>₹{liveTotals.grandTotal.toFixed(2)}</span>
                    </div>
                  </div>
                  <p className="text-[10px] text-teal-800">
                    🔒 An official unique sequential invoice number will be generated on submission.
                  </p>
                </div>
              </div>

              {/* Form Actions */}
              <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={createSaving}
                  onClick={() => setCreateDialogOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSaving || fetchingOwner || !selectedPlanId}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {createSaving ? <Loading label="Saving invoice…" size="compact" /> : <Check className="h-4 w-4" />}
                  <span>{createSaving ? "Saving Invoice…" : "Create & Save Invoice"}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Admin Invoice Delete Confirmation Modal */}
      {invoiceToDelete && (
        <div
          className="fixed top-[76px] inset-x-0 bottom-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 sm:p-6"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-invoice-title"
            className="my-auto max-h-[calc(100svh-108px)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-rose-600">
                <ShieldAlert className="h-5 w-5" />
                <h3 id="delete-invoice-title" className="text-base font-bold text-slate-900">
                  Remove Admin Invoice
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingInvoice}
                onClick={() => {
                  setInvoiceToDelete(null);
                  setDeleteInvoiceError(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {deleteInvoiceError && (
              <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                {deleteInvoiceError}
              </div>
            )}

            <div className="my-4 space-y-3 text-xs text-slate-600">
              <p className="text-slate-800">
                Are you sure you want to permanently remove this Admin-created invoice? This action cannot be undone.
              </p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Invoice No:</span>
                  <span className="font-mono font-bold text-teal-800">{invoiceToDelete.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Business / Owner:</span>
                  <span className="font-medium text-slate-800">{invoiceToDelete.businessName} ({invoiceToDelete.ownerName})</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Amount:</span>
                  <span className="font-bold text-slate-900">{formatCurrency(invoiceToDelete.grandTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Date:</span>
                  <span className="text-slate-700">{formatDate(invoiceToDelete.date)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={deletingInvoice}
                onClick={() => {
                  setInvoiceToDelete(null);
                  setDeleteInvoiceError(null);
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingInvoice}
                onClick={handleDeleteInvoice}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingInvoice ? <Loading label="Removing…" size="compact" /> : <Trash2 className="h-4 w-4" />}
                <span>{deletingInvoice ? "Removing…" : "Confirm Remove"}</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Loading } from "@/components/ui/Loading";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Filter, Plus, Search, Users } from "lucide-react";
import type { SubscriptionPlanSlot } from "@/lib/subscription-plans/schema";
import type { OwnerListItem, OwnerListResult } from "@/lib/owners/data";

function statusStyle(status: string): string {
  if (status === "active") return "bg-emerald-50 text-emerald-700";
  if (status === "inactive") return "bg-amber-50 text-amber-700";
  return "bg-slate-100 text-slate-600";
}

export function OwnerListClient() {
  const pathname = usePathname();

  const [owners, setOwners] = useState<OwnerListItem[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanSlot[]>([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [planId, setPlanId] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("ownerRemoved") !== "1") return;

    // Schedule the notice update after this effect flushes so React can
    // complete the pathname transition without a synchronous cascading render.
    queueMicrotask(() => setNotice("Owner Permanently Removed Successfully."));

    window.history.replaceState(
      window.history.state,
      "",
      "/admin/owners",
    );

    const timer = window.setTimeout(() => {
      setNotice((current) =>
        current === "Owner Permanently Removed Successfully." ? null : current,
      );
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/admin/subscription-plans", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error || "Subscription plans could not be loaded.",
          );
        }

        return result as { plans: SubscriptionPlanSlot[] };
      })
      .then((result) => {
        if (!controller.signal.aborted) {
          setPlans(result.plans);
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Subscription plans could not be loaded.",
          );
        }
      });

    return () => controller.abort();
  }, []);

  const loadOwners = useCallback(async (signal?: AbortSignal) => {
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
      const response = await fetch(
        `/api/admin/owners?${params.toString()}`,
        {
          cache: "no-store",
          signal,
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Owner records could not be loaded.",
        );
      }

      const data = result as OwnerListResult;

      if (!signal?.aborted) {
        setOwners(data.owners);
        setTotal(data.total);
      }
    } catch (cause) {
      if (!signal?.aborted) {
        setOwners([]);
        setTotal(0);
        setError(
          cause instanceof Error
            ? cause.message
            : "Owner records could not be loaded.",
        );
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [page, planId, query, status]);

  useEffect(() => {
    const controller = new AbortController();

    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void loadOwners(controller.signal);
      }
    });

    return () => controller.abort();
  }, [loadOwners, pathname]);

  function applySearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQuery(search.trim());
  }

  const pages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="mx-auto max-w-[1500px] px-4 pt-4 pb-5 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <Link
          href="/admin/owners/new"
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Owner
        </Link>
      </div>

      <form
        onSubmit={applySearch}
        className="mb-4 grid gap-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm sm:grid-cols-[minmax(220px,1fr)_180px_180px_auto]"
      >
        <label className="relative">
          <span className="sr-only">Search owners</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, business, email, mobile or Shop ID"
            className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </label>

        <label className="relative">
          <span className="sr-only">Filter by account status</span>
          <Filter
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <select
            value={status}
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value);
            }}
            className="w-full appearance-none rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="unknown">Unknown</option>
          </select>
        </label>

        <label>
          <span className="sr-only">Filter by assigned plan</span>
          <select
            value={planId}
            onChange={(event) => {
              setPage(1);
              setPlanId(event.target.value);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
          >
            <option value="">All plans</option>
            {plans.filter((plan) => plan.configured).map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
        >
          Search
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadOwners()}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"
        >
          {notice}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_3px_14px_rgba(15,35,70,0.04)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-800">
            Owner directory
          </h3>
          <span className="text-[11px] text-slate-500">
            {total.toLocaleString()} owners
          </span>
        </div>

        {loading ? (
          <div className="flex min-h-56 items-center justify-center" aria-busy="true">
            <Loading label="Loading owners" />
          </div>
        ) : owners.length ? (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[850px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    {[
                      "Owner / Business",
                      "Email / Mobile",
                      "Shop ID",
                      "Plan",
                      "Created",
                      "Status",
                      "",
                    ].map((heading) => (
                      <th
                        key={heading}
                        className="px-4 py-3 font-semibold"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {owners.map((owner) => (
                    <OwnerTableRow key={owner.uid} owner={owner} />
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-slate-100 md:hidden">
              {owners.map((owner) => (
                <li key={owner.uid} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {owner.ownerName}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {owner.businessName}
                      </p>
                    </div>
                    <StatusBadge status={owner.accountStatus} />
                  </div>

                  <p className="break-all text-[11px] text-slate-600">
                    {owner.email} · {owner.mobileNumber}
                  </p>

                  <p className="break-all text-[10px] text-slate-500">
                    Shop ID: {owner.shopId} · {owner.planName ?? "No plan"} ·{" "}
                    {new Date(owner.createdAt).toLocaleDateString()}
                  </p>

                  <Link
                    href={`/admin/owners/${encodeURIComponent(owner.uid)}`}
                    className="inline-flex rounded-lg border border-blue-100 px-3 py-2 text-[11px] font-semibold text-blue-700"
                  >
                    View owner
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="flex min-h-56 flex-col items-center justify-center px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>

            <p className="mt-3 text-sm font-semibold text-slate-800">
              {query || status !== "all" || planId
                ? "No owners match these filters"
                : "No Business Owners found"}
            </p>

            <p className="mt-1 max-w-md text-xs leading-5 text-slate-500">
              {query || status !== "all" || planId
                ? "Adjust the search or filters to see other owners."
                : "The live business_owners collection is empty. Create an owner only when you are ready to provision a real account."}
            </p>

            {!query && status === "all" && !planId && (
              <Link
                href="/admin/owners/new"
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Create Owner
              </Link>
            )}
          </div>
        )}

        {!loading && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="text-[11px] text-slate-500">
              Page {page} of {pages}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-40"
              >
                Previous
              </button>

              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((value) => value + 1)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function OwnerTableRow({ owner }: { owner: OwnerListItem }) {
  return (
    <tr className="hover:bg-slate-50/70">
      <td className="px-4 py-3">
        <p className="font-semibold text-slate-800">{owner.ownerName}</p>
        <p className="mt-0.5 text-[10px] text-slate-500">
          {owner.businessName}
        </p>
      </td>

      <td className="px-4 py-3">
        <p className="text-slate-700">{owner.email}</p>
        <p className="mt-0.5 text-[10px] text-slate-500">
          {owner.mobileNumber}
        </p>
      </td>

      <td className="px-4 py-3 font-mono text-[10px] text-slate-600">
        {owner.shopId}
      </td>

      <td className="px-4 py-3">
        <p className="font-medium text-slate-700">
          {owner.planName ?? "Not assigned"}
        </p>
        {owner.subscriptionStatus && (
          <p className="mt-0.5 capitalize text-[10px] text-slate-500">
            {owner.subscriptionStatus}
          </p>
        )}
      </td>

      <td className="px-4 py-3 text-slate-600">
        {new Date(owner.createdAt).toLocaleDateString()}
      </td>

      <td className="px-4 py-3">
        <StatusBadge status={owner.accountStatus} />
      </td>

      <td className="px-4 py-3 text-right">
        <Link
          href={`/admin/owners/${encodeURIComponent(owner.uid)}`}
          className="font-semibold text-blue-700 hover:text-blue-900"
        >
          View
        </Link>
      </td>
    </tr>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize ${statusStyle(status)}`}
    >
      {status}
    </span>
  );
}

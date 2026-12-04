"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CreditCard,
  FileText,
  LayoutDashboard,
  Menu,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SignOutButton } from "@/components/auth/SignOutButton";

const navigation: Array<{
  label: string;
  href?: string;
  icon: LucideIcon;
}> = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
  { label: "Owners", href: "/admin/owners", icon: Users },
  { label: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard },
  { label: "Subscription Plans", href: "/admin/subscription-plans", icon: CreditCard },
  { label: "Payments", href: "/admin/payments", icon: ReceiptText },
  { label: "Invoices", href: "/admin/invoices", icon: FileText },
  { label: "Reports", href: "/admin/reports", icon: BarChart3 },
  { label: "Settings", href: "/admin/settings", icon: Settings },
];

function NavigationItems({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Admin navigation" className="space-y-1">
      {navigation.map(({ label, href, icon: Icon }) => {
        const active = href === "/admin"
          ? pathname === "/admin"
          : Boolean(href && pathname.startsWith(href));
        const className = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
          active
            ? "bg-[#256670] font-semibold text-white shadow-sm shadow-[#1a444a]/30"
            : href
              ? "text-teal-50/90 hover:bg-white/15 hover:text-white"
              : "cursor-not-allowed text-teal-100/40"
        }`;

        if (!href) {
          return (
            <div key={label} aria-disabled="true" title="Not available in this module" className={className}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </div>
          );
        }

        return (
          <Link
            key={label}
            href={href}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
            style={active ? { backgroundColor: "#256670" } : undefined}
            className={className}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pageTitle = pathname.startsWith("/admin/subscription-plans")
    ? "Subscription Plans"
    : pathname.startsWith("/admin/owners")
      ? "Business Owners"
      : pathname.startsWith("/admin/subscriptions")
        ? "Subscriptions"
        : pathname.startsWith("/admin/payments")
          ? "Payments"
          : pathname.startsWith("/admin/invoices")
            ? "Invoices"
            : pathname.startsWith("/admin/reports")
              ? "Reports"
              : pathname.startsWith("/admin/settings")
                ? "Settings"
                : "Dashboard";
  const subtitle = pageTitle === "Dashboard"
    ? "Overview of TGSoft platform"
    : pageTitle === "Subscription Plans"
      ? "Configure platform subscription plans"
      : pageTitle === "Business Owners"
        ? "Manage Business Owner accounts"
        : pageTitle === "Subscriptions"
          ? "Manage owner subscriptions"
          : pageTitle === "Invoices"
            ? "Centralized invoice management, monitoring and billing"
            : pageTitle === "Reports"
              ? "Platform analytics, financial summaries and owner reports"
              : pageTitle === "Settings"
                ? "Platform preferences, billing defaults and Super Admin security"
                : "Manual payment tracking, receipts and revenue records";

  return (
    <div className="min-h-svh bg-[#f2f6fd] text-slate-900">
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
        />
      )}

      <aside
        style={{ backgroundColor: "#409DAB" }}
        className={`fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col overflow-hidden bg-[#409DAB] text-white shadow-xl shadow-teal-950/15 transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div
          style={{ backgroundColor: "#409DAB" }}
          className="flex h-[76px] items-center gap-3 border-b border-white/15 px-5"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-md shadow-teal-950/20 ring-1 ring-white/30">
            <img
              src="/tg%20logo.jpeg"
              alt="TGSoft Logo"
              className="h-full w-full object-contain"
            />
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight">TGSoft</p>
            <p className="text-[11px] text-teal-50/80">Super Admin</p>
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="ml-auto rounded-lg p-2 text-teal-50 hover:bg-white/15 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          style={{ backgroundColor: "#409DAB", scrollbarWidth: "none", msOverflowStyle: "none" }}
          className="no-scrollbar flex-1 overflow-y-auto px-3 py-5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          <p className="px-3 pb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-teal-100/60">
            Platform
          </p>
          <NavigationItems pathname={pathname} onNavigate={() => setMobileMenuOpen(false)} />
        </div>

        <div
          style={{ backgroundColor: "#409DAB" }}
          className="border-t border-white/15 p-4"
        >
          <p className="mb-3 px-2 text-[11px] text-teal-100/70">TGSoft Super Admin Portal</p>
          <SignOutButton />
        </div>
      </aside>

      <div className="min-h-svh lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 shadow-sm shadow-slate-900/[0.02] backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">{pageTitle}</h1>
              <p className="hidden text-xs text-slate-500 sm:block">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 shadow-sm sm:flex">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-white p-0.5 shadow-xs">
                <img
                  src="/tg%20logo.jpeg"
                  alt="TGSoft"
                  className="h-full w-full object-contain"
                />
              </span>
              <div>
                <p className="text-xs font-semibold leading-4 text-slate-800">Super Admin</p>
                <p className="text-[10px] leading-3 text-slate-500">Secure session</p>
              </div>
            </div>
            <div className="sm:hidden">
              <SignOutButton />
            </div>
          </div>
        </header>

        <main className="relative min-h-[calc(100svh-76px)]">
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 flex select-none items-center justify-center overflow-hidden lg:pl-[248px]"
          >
            <img
              src="/tg%20logo.jpeg"
              alt=""
              className="w-[480px] max-w-[60vw] object-contain opacity-[0.025] mix-blend-multiply"
            />
          </div>
          <div className="relative z-10">{children}</div>
        </main>
      </div>
    </div>
  );
}

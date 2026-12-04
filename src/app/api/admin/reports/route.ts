import { NextResponse } from "next/server";
import { apiError, requireSuperAdmin } from "@/lib/admin/api";
import { isReportDatePreset, resolveReportDateRange } from "@/lib/reports/aggregation";
import { getReportsPayload } from "@/lib/reports/data";
import type { ReportCategory, ReportsPayload } from "@/lib/reports/types";

export const dynamic = "force-dynamic";

function csvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

function buildCsv(payload: ReportsPayload, category: ReportCategory): string {
  let headers: string[] = [];
  let rows: string[][] = [];

  switch (category) {
    case "subscriptions": {
      headers = [
        "Owner Name",
        "Business Name",
        "Shop ID",
        "Plan",
        "Status",
        "Price",
        "Start Date",
        "Expiry Date",
        "Renewal Date",
      ];
      rows = payload.subscriptions.map((s) => [
        csvCell(s.ownerName),
        csvCell(s.businessName),
        csvCell(s.shopId),
        csvCell(s.planName),
        csvCell(s.status),
        csvCell(s.priceAmount ?? ""),
        csvCell(s.startAt ?? ""),
        csvCell(s.expiresAt ?? ""),
        csvCell(s.renewalAt ?? ""),
      ]);
      break;
    }
    case "invoices": {
      headers = [
        "Invoice No",
        "Date",
        "Business Name",
        "Owner Name",
        "Shop ID",
        "Customer Name",
        "Customer Phone",
        "Creator",
        "Payment Method",
        "Payment Status",
        "Grand Total",
      ];
      rows = payload.invoices.map((inv) => [
        csvCell(inv.invoiceNumber),
        csvCell(inv.date ?? ""),
        csvCell(inv.businessName),
        csvCell(inv.ownerName),
        csvCell(inv.shopId),
        csvCell(inv.customerName),
        csvCell(inv.customerPhone),
        csvCell(inv.createdBy === "super_admin" ? "Super Admin" : "Owner"),
        csvCell(inv.paymentMethod),
        csvCell(inv.paymentStatus),
        csvCell(inv.grandTotal),
      ]);
      break;
    }
    case "payments": {
      headers = [
        "Receipt Ref",
        "Payment Date",
        "Owner Name",
        "Business Name",
        "Shop ID",
        "Plan",
        "Method",
        "Transaction ID",
        "Status",
        "Amount",
        "Currency",
      ];
      rows = payload.payments.map((p) => [
        csvCell(p.paymentReference),
        csvCell(p.paymentDate ?? ""),
        csvCell(p.ownerName),
        csvCell(p.businessName),
        csvCell(p.shopId),
        csvCell(p.planName ?? ""),
        csvCell(p.paymentMethod),
        csvCell(p.transactionReference),
        csvCell(p.status),
        csvCell(p.amount),
        csvCell(p.currency),
      ]);
      break;
    }
    case "account_status": {
      headers = [
        "Owner Name",
        "Business Name",
        "Shop ID",
        "Email",
        "Account Status",
        "Auth Disabled",
        "Subscription Status",
        "Plan",
        "Created At",
      ];
      rows = payload.ownerBreakdowns.map((o) => [
        csvCell(o.ownerName),
        csvCell(o.businessName),
        csvCell(o.shopId),
        csvCell(o.email),
        csvCell(o.accountStatus),
        csvCell(o.authDisabled === null ? "Unknown" : o.authDisabled ? "Yes" : "No"),
        csvCell(o.subscriptionStatus),
        csvCell(o.planName ?? ""),
        csvCell(o.createdAt ?? ""),
      ]);
      break;
    }
    case "usage": {
      headers = [
        "Owner Name",
        "Business Name",
        "Shop ID",
        "Plan",
        "Employees",
        "Employees Limit",
        "Products",
        "Products Limit",
        "Monthly Invoices",
        "Monthly Invoice Limit",
        "Attendance Records",
      ];
      rows = payload.ownerBreakdowns.map((o) => [
        csvCell(o.ownerName),
        csvCell(o.businessName),
        csvCell(o.shopId),
        csvCell(o.planName ?? ""),
        csvCell(o.employeesCount ?? "Unavailable"),
        csvCell(o.planLimits?.employees ?? "Unlimited/NA"),
        csvCell(o.productsCount ?? "Unavailable"),
        csvCell(o.planLimits?.products ?? "Unlimited/NA"),
        csvCell(o.monthlyInvoicesCount ?? "Unavailable"),
        csvCell(o.planLimits?.monthlyInvoices ?? "Unlimited/NA"),
        csvCell(o.attendanceCount ?? "Unavailable"),
      ]);
      break;
    }
    case "owners":
    case "overview":
    default: {
      headers = [
        "Owner Name",
        "Business Name",
        "Shop ID",
        "Email",
        "Mobile",
        "Account Status",
        "Subscription Status",
        "Plan",
        "Invoices",
        "Invoice Billed Total",
        "Payments",
        "Revenue Collected",
      ];
      rows = payload.ownerBreakdowns.map((o) => [
        csvCell(o.ownerName),
        csvCell(o.businessName),
        csvCell(o.shopId),
        csvCell(o.email),
        csvCell(o.mobileNumber),
        csvCell(o.accountStatus),
        csvCell(o.subscriptionStatus),
        csvCell(o.planName ?? ""),
        csvCell(o.invoiceCount),
        csvCell(o.invoiceBilledTotal),
        csvCell(o.paymentCount),
        csvCell(o.paymentCollectedTotal),
      ]);
      break;
    }
  }

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
}

export async function GET(request: Request) {
  const { response } = await requireSuperAdmin();
  if (response) return response;

  const url = new URL(request.url);
  const params = url.searchParams;
  const rawPreset = (params.get("preset") ?? "all").trim();
  const fromDate = params.get("fromDate")?.trim() || null;
  const toDate = params.get("toDate")?.trim() || null;
  const ownerUid = params.get("ownerUid")?.trim() || null;
  const category = (params.get("category") ?? "overview").trim() as ReportCategory;
  const format = (params.get("format") ?? "json").trim();

  if (!isReportDatePreset(rawPreset)) {
    return apiError("Invalid date range preset.", 400);
  }

  try {
    const range = resolveReportDateRange(rawPreset, fromDate, toDate);
    const payload = await getReportsPayload({
      preset: rawPreset,
      from: range.from,
      to: range.to,
      ownerUidFilter: ownerUid,
    });

    if (format === "csv") {
      const csv = buildCsv(payload, category);
      const dateTag = new Date().toISOString().slice(0, 10);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="tgsoft-report-${category}-${dateTag}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof RangeError) {
      return apiError(error.message, 400);
    }
    console.error("[Reports API] Failed to generate reports:", error);
    return apiError("Reports data could not be loaded.", 500);
  }
}

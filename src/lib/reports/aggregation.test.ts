import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildReportsPayload, resolveReportDateRange } from "./aggregation";

describe("Reports Date Range Resolution", () => {
  it("resolves all, 7d, and month presets accurately", () => {
    const now = new Date("2026-12-04T10:00:00.000Z");

    const allRange = resolveReportDateRange("all", null, null, now);
    assert.equal(allRange.from, null);
    assert.equal(allRange.to, null);

    const monthRange = resolveReportDateRange("month", null, null, now);
    assert.equal(monthRange.from?.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(monthRange.to?.toISOString(), "2026-12-04T23:59:59.999Z");

    const sevenDayRange = resolveReportDateRange("7d", null, null, now);
    assert.equal(sevenDayRange.from?.toISOString(), "2026-11-28T00:00:00.000Z");
  });

  it("throws RangeError when custom fromDate is after toDate", () => {
    assert.throws(
      () => resolveReportDateRange("custom", "2026-12-10", "2026-12-01"),
      RangeError,
    );
  });
});

describe("Reports Aggregation", () => {
  const baseInput = {
    now: new Date("2026-12-04T10:00:00.000Z"),
    preset: "all" as const,
    from: null,
    to: null,
    ownerUidFilter: null,
    collectionsAvailable: {
      owners: true,
      subscriptions: true,
      plans: true,
      invoices: true,
      payments: true,
      employees: true,
      products: true,
      attendance: false,
    },
    owners: [
      {
        uid: "u1",
        shopId: "s1",
        ownerName: "Owner One",
        businessName: "Shop One",
        email: "one@example.com",
        mobileNumber: "9876543210",
        createdAt: new Date("2026-11-01T00:00:00.000Z"),
        accountStatus: "active" as const,
        authDisabled: false,
      },
      {
        uid: "u2",
        shopId: "s2",
        ownerName: "Owner Two",
        businessName: "Shop Two",
        email: "two@example.com",
        mobileNumber: "9876543211",
        createdAt: new Date("2026-11-10T00:00:00.000Z"),
        accountStatus: "inactive" as const,
        authDisabled: true,
      },
    ],
    subscriptions: [
      {
        ownerUid: "u1",
        shopId: "s1",
        planId: "plan-1",
        planName: "Basic Plan",
        status: "active" as const,
        startAt: new Date("2026-11-01T00:00:00.000Z"),
        expiresAt: new Date("2026-12-30T00:00:00.000Z"),
        renewalAt: new Date("2026-12-30T00:00:00.000Z"),
        priceAmount: 299,
        currencyCode: "INR",
        limits: { employees: 5, products: 100, monthlyInvoices: 500 },
      },
      {
        ownerUid: "u2",
        shopId: "s2",
        planId: "plan-2",
        planName: "Pro Plan",
        status: "expired" as const,
        startAt: new Date("2026-10-01T00:00:00.000Z"),
        expiresAt: new Date("2026-11-01T00:00:00.000Z"),
        renewalAt: null,
        priceAmount: 599,
        currencyCode: "INR",
        limits: { employees: 20, products: 1000, monthlyInvoices: 5000 },
      },
    ],
    invoices: [
      {
        id: "inv1",
        invoiceNumber: "122026-00001",
        ownerUid: "u1",
        shopId: "s1",
        ownerName: "Owner One",
        businessName: "Shop One",
        customerName: "Cust A",
        customerPhone: "9999999999",
        date: new Date("2026-12-02T00:00:00.000Z"),
        createdBy: "owner" as const,
        paymentMethod: "Cash",
        paymentStatus: "completed",
        grandTotal: 500,
      },
      {
        id: "inv2",
        invoiceNumber: "ADM-00001",
        ownerUid: "u1",
        shopId: "s1",
        ownerName: "Owner One",
        businessName: "Shop One",
        customerName: "Owner One",
        customerPhone: "9876543210",
        date: new Date("2026-11-15T00:00:00.000Z"),
        createdBy: "super_admin" as const,
        paymentMethod: "UPI",
        paymentStatus: "pending",
        grandTotal: 299,
      },
    ],
    payments: [
      {
        id: "p1",
        paymentReference: "0001",
        ownerUid: "u1",
        shopId: "s1",
        ownerName: "Owner One",
        businessName: "Shop One",
        planName: "Basic Plan",
        amount: 299,
        currency: "INR",
        paymentMethod: "upi",
        paymentDate: new Date("2026-12-01T00:00:00.000Z"),
        transactionReference: "TXN1",
        status: "completed",
      },
      {
        id: "p2",
        paymentReference: "0002",
        ownerUid: "u2",
        shopId: "s2",
        ownerName: "Owner Two",
        businessName: "Shop Two",
        planName: "Pro Plan",
        amount: 599,
        currency: "INR",
        paymentMethod: "cash",
        paymentDate: new Date("2026-11-20T00:00:00.000Z"),
        transactionReference: "TXN2",
        status: "failed",
      },
    ],
    usage: {
      employeesByShop: new Map([["s1", 3]]),
      productsByShop: new Map([["s1", 25], ["s2", 10]]),
      attendanceByShop: new Map(),
    },
  };

  it("aggregates totals, distinguishes unavailable collections from zero, and computes owner breakdowns", () => {
    const payload = buildReportsPayload(baseInput);

    assert.equal(payload.summary.totalOwners, 2);
    assert.equal(payload.summary.activeOwners, 1);
    assert.equal(payload.summary.inactiveOwners, 1);
    assert.equal(payload.summary.authDisabledOwners, 1);

    assert.equal(payload.summary.activeSubscriptions, 1);
    assert.equal(payload.summary.expiredSubscriptions, 1);

    assert.equal(payload.summary.totalInvoices, 2);
    assert.equal(payload.summary.ownerInvoicesCount, 1);
    assert.equal(payload.summary.adminInvoicesCount, 1);
    assert.equal(payload.summary.totalInvoiceValue, 799);
    assert.equal(payload.summary.paidInvoiceValue, 500);
    assert.equal(payload.summary.pendingInvoiceValue, 299);

    assert.equal(payload.summary.totalPaymentsCount, 2);
    assert.equal(payload.summary.completedPaymentsCount, 1);
    assert.equal(payload.summary.failedPaymentsCount, 1);
    assert.equal(payload.summary.totalRevenueCollected, 299);

    assert.equal(payload.summary.totalEmployees, 3);
    assert.equal(payload.summary.totalProducts, 35);
    // Attendance collection marked unavailable -> null, NOT 0
    assert.equal(payload.summary.totalAttendanceRecords, null);
    assert.equal(payload.summary.storageUsageBytes, null);

    const u1 = payload.ownerBreakdowns.find((o) => o.uid === "u1");
    assert.ok(u1);
    assert.equal(u1.invoiceCount, 2);
    assert.equal(u1.paymentCollectedTotal, 299);
    assert.equal(u1.employeesCount, 3);
    assert.equal(u1.attendanceCount, null);
  });

  it("filters by ownerUid and date range", () => {
    const payload = buildReportsPayload({
      ...baseInput,
      ownerUidFilter: "u1",
      preset: "month",
      from: new Date("2026-12-01T00:00:00.000Z"),
      to: new Date("2026-12-04T23:59:59.999Z"),
    });

    assert.equal(payload.summary.totalOwners, 1);
    assert.equal(payload.summary.totalInvoices, 1);
    assert.equal(payload.summary.totalInvoiceValue, 500);
    assert.equal(payload.summary.totalRevenueCollected, 299);
  });
});

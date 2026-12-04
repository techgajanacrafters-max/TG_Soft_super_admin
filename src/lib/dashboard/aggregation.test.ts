import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aggregateDashboardData } from "./aggregation";
import { resolveDashboardDateRange } from "./date-range";

describe("aggregateDashboardData", () => {
  const now = new Date("2026-03-18T12:00:00.000Z");
  const range = resolveDashboardDateRange(
    "custom",
    "2026-03-01",
    "2026-03-31",
    now,
  );

  it("counts owner access and current subscription states from authoritative records", () => {
    const result = aggregateDashboardData({
      ownersAvailable: true,
      subscriptionsAvailable: true,
      range,
      now,
      owners: [
        {
          uid: "active",
          createdAt: "2026-03-01T00:00:00.000Z",
          accountStatus: "active",
          authDisabled: false,
        },
        {
          uid: "expired",
          createdAt: "2026-02-01T00:00:00.000Z",
          accountStatus: "inactive",
          authDisabled: true,
        },
        {
          uid: "no-subscription",
          createdAt: "2026-03-31T23:59:59.000Z",
          accountStatus: "active",
          authDisabled: false,
        },
        {
          uid: "disabled-auth",
          createdAt: "2026-03-18T12:00:00.000Z",
          accountStatus: "active",
          authDisabled: true,
        },
      ],
      subscriptions: [
        {
          uid: "active",
          data: {
            status: "active",
            expiresAt: "2026-03-22T12:00:00.000Z",
            renewalAt: "2026-03-22T12:00:00.000Z",
            planId: "plan-1",
            planSnapshot: { name: "Starter" },
          },
        },
        {
          uid: "expired",
          data: {
            status: "active",
            expiresAt: "2026-03-17T12:00:00.000Z",
            planId: "plan-2",
          },
        },
      ],
      history: [],
    });

    assert.equal(result.stats.totalOwners.value, 4);
    assert.equal(result.stats.activeOwners.value, 2);
    assert.equal(result.stats.expiredOwners.value, 1);
    assert.equal(result.stats.activeSubscriptions.value, 1);
    assert.equal(result.stats.upcomingRenewals.value, 1);
    assert.equal(result.analytics.planDistribution.points[0]?.label, "Starter");
    assert.equal(result.analytics.planDistribution.points[0]?.value, 1);
    assert.equal(result.analytics.monthlyRevenue.available, false);
    assert.equal(result.stats.totalRevenue.value, null);
  });

  it("filters registrations and subscription activities to the inclusive UTC range", () => {
    const result = aggregateDashboardData({
      ownersAvailable: true,
      subscriptionsAvailable: true,
      range,
      now,
      owners: [
        {
          uid: "before",
          createdAt: "2026-02-28T23:59:59.000Z",
          accountStatus: "active",
          authDisabled: false,
        },
        {
          uid: "from",
          createdAt: "2026-03-01T00:00:00.000Z",
          accountStatus: "active",
          authDisabled: false,
        },
        {
          uid: "to",
          createdAt: "2026-03-31T23:59:59.000Z",
          accountStatus: "active",
          authDisabled: false,
        },
        {
          uid: "after",
          createdAt: "2026-04-01T00:00:00.000Z",
          accountStatus: "active",
          authDisabled: false,
        },
      ],
      subscriptions: [],
      history: [
        {
          id: "inside",
          data: {
            action: "plan_changed",
            timestamp: "2026-03-12T10:00:00.000Z",
          },
        },
        {
          id: "outside",
          data: {
            action: "renew",
            timestamp: "2026-04-01T00:00:00.000Z",
          },
        },
      ],
    });

    assert.equal(result.analytics.ownerRegistrations.points.reduce((sum, point) => sum + point.value, 0), 2);
    assert.deepEqual(result.activities.subscriptions.map((activity) => activity.id), ["inside"]);
  });

  it("accurately aggregates completed payments, dedupes, and excludes pending or failed payments", () => {
    const result = aggregateDashboardData({
      ownersAvailable: true,
      subscriptionsAvailable: true,
      paymentsAvailable: true,
      range,
      now,
      owners: [],
      subscriptions: [],
      history: [],
      payments: [
        {
          id: "pay-1",
          amount: 1500,
          status: "completed",
          paymentDate: "2026-03-10T10:00:00.000Z",
          transactionReference: "TXN12345",
          ownerUid: "owner-1",
        },
        {
          id: "pay-2",
          amount: 2500,
          status: "completed",
          paymentDate: "2026-03-15T10:00:00.000Z",
          transactionReference: "TXN99999",
          ownerUid: "owner-2",
        },
        // Duplicate payment with same ID
        {
          id: "pay-1",
          amount: 1500,
          status: "completed",
          paymentDate: "2026-03-10T10:00:00.000Z",
          transactionReference: "TXN12345",
          ownerUid: "owner-1",
        },
        // Duplicate transaction reference for same owner
        {
          id: "pay-3",
          amount: 1500,
          status: "completed",
          paymentDate: "2026-03-10T12:00:00.000Z",
          transactionReference: "TXN12345",
          ownerUid: "owner-1",
        },
        // Pending payment (must NOT be counted)
        {
          id: "pay-4",
          amount: 5000,
          status: "pending",
          paymentDate: "2026-03-16T10:00:00.000Z",
          transactionReference: "TXN_PENDING",
          ownerUid: "owner-3",
        },
        // Failed payment (must NOT be counted)
        {
          id: "pay-5",
          amount: 3000,
          status: "failed",
          paymentDate: "2026-03-17T10:00:00.000Z",
          transactionReference: "TXN_FAILED",
          ownerUid: "owner-4",
        },
      ],
    });

    assert.equal(result.stats.totalPayments.available, true);
    assert.equal(result.stats.totalPayments.value, 2);
    assert.equal(result.stats.totalRevenue.available, true);
    assert.equal(result.stats.totalRevenue.value, 4000); // 1500 + 2500
    assert.equal(result.analytics.monthlyRevenue.available, true);
    const revenueSum = result.analytics.monthlyRevenue.points.reduce((sum, p) => sum + p.value, 0);
    assert.equal(revenueSum, 4000);
    assert.equal(result.activities.payments.length, 2);
    assert.equal(result.dataNotice, null);
  });
});

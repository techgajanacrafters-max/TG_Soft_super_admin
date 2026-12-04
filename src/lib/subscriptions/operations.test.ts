import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Timestamp } from "firebase-admin/firestore";
import {
  calculateRemainingDays,
  calculateTotalDurationDays,
  effectiveSubscriptionStatus,
  expiryFrom,
  paymentAttestation,
} from "./schema";

describe("subscription operations, dates and policies", () => {
  const baseTime = new Date("2026-06-01T12:00:00.000Z");

  describe("PART 1: Extend Subscription (exactly 30 calendar days)", () => {
    it("extends an active subscription by exactly 30 days from its existing expiry date", () => {
      const activeExpiry = new Date("2026-06-20T12:00:00.000Z");
      const isExpired = activeExpiry <= baseTime;
      assert.equal(isExpired, false);

      const newExpiry = expiryFrom(
        activeExpiry > baseTime ? activeExpiry : baseTime,
        30,
      );
      assert.equal(newExpiry.toISOString(), "2026-07-20T12:00:00.000Z");

      const diffDays = Math.round((newExpiry.getTime() - activeExpiry.getTime()) / 86_400_000);
      assert.equal(diffDays, 30);
    });

    it("extends an expired subscription by exactly 30 days from current date without past expiry", () => {
      const expiredDate = new Date("2026-05-15T12:00:00.000Z");
      const isExpired = expiredDate <= baseTime;
      assert.equal(isExpired, true);

      const newExpiry = expiryFrom(
        expiredDate > baseTime ? expiredDate : baseTime,
        30,
      );
      assert.equal(newExpiry.toISOString(), "2026-07-01T12:00:00.000Z");
      assert.ok(newExpiry > baseTime);
    });
  });

  describe("PART 2: Renew Subscription", () => {
    const planDurationDays = 90;

    it("renews an active subscription using configured plan duration from existing expiry", () => {
      const activeExpiry = new Date("2026-06-15T12:00:00.000Z");
      const base = activeExpiry > baseTime ? activeExpiry : baseTime;
      const renewedExpiry = expiryFrom(base, planDurationDays);

      assert.equal(renewedExpiry.toISOString(), "2026-09-13T12:00:00.000Z");
      const diffDays = Math.round((renewedExpiry.getTime() - activeExpiry.getTime()) / 86_400_000);
      assert.equal(diffDays, 90);
    });

    it("renews an expired or suspended subscription using configured plan duration from current date", () => {
      const pastExpiry = new Date("2026-05-01T12:00:00.000Z");
      const base = pastExpiry > baseTime ? pastExpiry : baseTime;
      const renewedExpiry = expiryFrom(base, planDurationDays);

      assert.equal(renewedExpiry.toISOString(), "2026-08-30T12:00:00.000Z");
      assert.ok(renewedExpiry > baseTime);
    });
  });

  describe("PART 3: Change Subscription Plan", () => {
    it("preserves existing future expiry date when changing plan on an active subscription", () => {
      const currentExpiry = new Date("2026-08-01T12:00:00.000Z");
      let expiry = currentExpiry;
      if (!expiry || expiry <= baseTime) {
        expiry = expiryFrom(baseTime, 30);
      }
      assert.equal(expiry.toISOString(), "2026-08-01T12:00:00.000Z");
    });

    it("sets new expiry from current date when changing plan on an expired subscription", () => {
      const currentExpiry = new Date("2026-05-01T12:00:00.000Z");
      const newPlanDurationDays = 30;
      let expiry = currentExpiry;
      if (!expiry || expiry <= baseTime) {
        expiry = expiryFrom(baseTime, newPlanDurationDays);
      }
      assert.equal(expiry.toISOString(), "2026-07-01T12:00:00.000Z");
      assert.ok(expiry > baseTime);
    });
  });

  describe("PART 4: Calculations & Status Derivations", () => {
    it("correctly calculates remaining days without timezone or off-by-one errors", () => {
      const futureExpiry = new Date("2026-06-11T12:00:00.000Z");
      assert.equal(calculateRemainingDays(futureExpiry, baseTime), 10);

      const pastExpiry = new Date("2026-05-20T12:00:00.000Z");
      assert.equal(calculateRemainingDays(pastExpiry, baseTime), 0);
    });

    it("correctly calculates total subscription duration in days", () => {
      const startAt = new Date("2026-06-01T12:00:00.000Z");
      const expiresAt = new Date("2026-07-01T12:00:00.000Z");
      assert.equal(calculateTotalDurationDays(startAt, expiresAt), 30);
    });

    it("correctly derives effective subscription status for active, expiring-soon, and expired", () => {
      const in6Days = new Date("2026-06-07T12:00:00.000Z");
      const in15Days = new Date("2026-06-16T12:00:00.000Z");
      const inPast = new Date("2026-05-30T12:00:00.000Z");

      assert.equal(effectiveSubscriptionStatus("active", Timestamp.fromDate(in15Days), baseTime), "active");
      assert.equal(effectiveSubscriptionStatus("active", Timestamp.fromDate(in6Days), baseTime), "expiringSoon");
      assert.equal(effectiveSubscriptionStatus("active", Timestamp.fromDate(inPast), baseTime), "expired");
      assert.equal(effectiveSubscriptionStatus("suspended", Timestamp.fromDate(in15Days), baseTime), "expired");
    });
  });
});

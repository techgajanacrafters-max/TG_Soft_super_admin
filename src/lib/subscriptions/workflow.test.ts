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
  const baseTime = new Date("2026-06-01T00:00:00.000Z");

  describe("PART 1: Extend Subscription (exactly 30 calendar days)", () => {
    it("extends an active subscription by exactly 30 days from its existing expiry date", () => {
      const existingExpiry = new Date("2026-06-15T00:00:00.000Z");
      const actionTime = new Date("2026-06-05T00:00:00.000Z"); // active, unexpired

      const base = existingExpiry && existingExpiry > actionTime ? existingExpiry : actionTime;
      const newExpiry = expiryFrom(base, 30);

      assert.equal(newExpiry.toISOString(), "2026-07-15T00:00:00.000Z");
      assert.equal((newExpiry.getTime() - existingExpiry.getTime()) / 86_400_000, 30);
    });

    it("extends an expired subscription by exactly 30 days from current date without past expiry", () => {
      const expiredDate = new Date("2026-05-01T00:00:00.000Z");
      const actionTime = new Date("2026-06-05T00:00:00.000Z"); // already expired

      const base = expiredDate && expiredDate > actionTime ? expiredDate : actionTime;
      const newExpiry = expiryFrom(base, 30);

      assert.equal(newExpiry.toISOString(), "2026-07-05T00:00:00.000Z");
      assert.ok(newExpiry > actionTime, "New expiry must be in the future");
    });
  });

  describe("PART 2: Renew Subscription", () => {
    it("renews an active subscription using configured plan duration from existing expiry", () => {
      const existingExpiry = new Date("2026-06-20T00:00:00.000Z");
      const actionTime = new Date("2026-06-05T00:00:00.000Z");
      const planDurationDays = 365;

      const base = existingExpiry && existingExpiry > actionTime ? existingExpiry : actionTime;
      const newExpiry = expiryFrom(base, planDurationDays);

      assert.equal((newExpiry.getTime() - existingExpiry.getTime()) / 86_400_000, 365);
      assert.equal(newExpiry.toISOString(), "2027-06-20T00:00:00.000Z");
    });

    it("renews an expired or suspended subscription using configured plan duration from current date", () => {
      const expiredDate = new Date("2026-05-15T00:00:00.000Z");
      const actionTime = new Date("2026-06-05T00:00:00.000Z");
      const planDurationDays = 90;

      const base = expiredDate && expiredDate > actionTime ? expiredDate : actionTime;
      const newExpiry = expiryFrom(base, planDurationDays);

      assert.equal(newExpiry.toISOString(), "2026-09-03T00:00:00.000Z");
      assert.equal((newExpiry.getTime() - actionTime.getTime()) / 86_400_000, 90);
    });
  });

  describe("PART 3: Change Subscription Plan", () => {
    it("preserves existing future expiry date when changing plan on an active subscription", () => {
      const existingExpiry = new Date("2026-08-01T00:00:00.000Z");
      const actionTime = new Date("2026-06-05T00:00:00.000Z");
      const newPlanDurationDays = 30;

      let expiry = existingExpiry;
      if (!expiry || expiry <= actionTime) {
        expiry = expiryFrom(actionTime, newPlanDurationDays);
      }

      assert.equal(expiry.toISOString(), "2026-08-01T00:00:00.000Z");
    });

    it("sets new expiry from current date when changing plan on an expired subscription", () => {
      const existingExpiry = new Date("2026-05-01T00:00:00.000Z");
      const actionTime = new Date("2026-06-05T00:00:00.000Z");
      const newPlanDurationDays = 60;

      let expiry = existingExpiry;
      if (!expiry || expiry <= actionTime) {
        expiry = expiryFrom(actionTime, newPlanDurationDays);
      }

      assert.equal(expiry.toISOString(), "2026-08-04T00:00:00.000Z");
      assert.equal((expiry.getTime() - actionTime.getTime()) / 86_400_000, 60);
    });
  });

  describe("PART 4: Calculations & Status Derivations", () => {
    it("correctly calculates remaining days without timezone or off-by-one errors", () => {
      const now = new Date("2026-06-01T12:00:00.000Z");
      const expiry = new Date("2026-06-05T00:00:00.000Z");

      const remaining = calculateRemainingDays(expiry, now);
      assert.equal(remaining, 4);

      const pastExpiry = new Date("2026-05-31T00:00:00.000Z");
      assert.equal(calculateRemainingDays(pastExpiry, now), 0);
    });

    it("correctly calculates total subscription duration in days", () => {
      const startAt = new Date("2026-01-01T00:00:00.000Z");
      const expiresAt = new Date("2026-01-31T00:00:00.000Z");

      assert.equal(calculateTotalDurationDays(startAt, expiresAt), 30);
    });

    it("correctly derives effective subscription status for active, expiring-soon, and expired", () => {
      const now = new Date("2026-06-01T00:00:00.000Z");

      assert.equal(
        effectiveSubscriptionStatus("active", new Date("2026-06-05T00:00:00.000Z"), now),
        "expiringSoon",
      );

      assert.equal(
        effectiveSubscriptionStatus("active", new Date("2026-06-20T00:00:00.000Z"), now),
        "active",
      );

      assert.equal(
        effectiveSubscriptionStatus("active", new Date("2026-05-30T00:00:00.000Z"), now),
        "expired",
      );

      assert.equal(
        effectiveSubscriptionStatus("suspended", new Date("2026-06-20T00:00:00.000Z"), now),
        "expired",
      );
    });
  });
});

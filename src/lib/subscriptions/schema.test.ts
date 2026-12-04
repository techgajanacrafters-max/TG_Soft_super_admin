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

describe("subscription status and dates", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");

  it("derives expiring-soon and expired states without changing stored status", () => {
    assert.equal(
      effectiveSubscriptionStatus("active", Timestamp.fromDate(new Date("2026-01-07T00:00:00Z")), now),
      "expiringSoon",
    );
    assert.equal(
      effectiveSubscriptionStatus("active", Timestamp.fromDate(now), now),
      "expired",
    );
    assert.equal(effectiveSubscriptionStatus("pending", null, now), "pending");
  });

  it("uses fixed UTC durations and validates payment references", () => {
    assert.equal(expiryFrom(now, 30).toISOString(), "2026-01-31T00:00:00.000Z");
    assert.equal(paymentAttestation("  TXN-123  "), "TXN-123");
    assert.equal(paymentAttestation("  "), null);
    assert.equal(paymentAttestation("x".repeat(201)), null);
  });

  it("calculates remaining days accurately without off-by-one errors", () => {
    // 5 days remaining
    const expiryFuture = new Date("2026-01-06T00:00:00.000Z");
    assert.equal(calculateRemainingDays(expiryFuture, now), 5);

    // Exact moment -> 0
    assert.equal(calculateRemainingDays(now, now), 0);

    // Past date -> 0
    const expiryPast = new Date("2025-12-31T00:00:00.000Z");
    assert.equal(calculateRemainingDays(expiryPast, now), 0);

    // Null or invalid -> 0
    assert.equal(calculateRemainingDays(null, now), 0);
  });

  it("calculates total duration in days accurately", () => {
    const start = new Date("2026-01-01T00:00:00.000Z");
    const expiry = new Date("2026-01-31T00:00:00.000Z");
    assert.equal(calculateTotalDurationDays(start, expiry), 30);

    const extendedExpiry = new Date("2026-03-02T00:00:00.000Z");
    assert.equal(calculateTotalDurationDays(start, extendedExpiry), 60);

    assert.equal(calculateTotalDurationDays(null, expiry), 0);
    assert.equal(calculateTotalDurationDays(start, null), 0);
  });
});

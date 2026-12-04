import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SUBSCRIPTION_PLAN_IDS, validateSubscriptionPlan } from "./schema";

function planInput(overrides: Record<string, unknown> = {}) {
  return {
    id: SUBSCRIPTION_PLAN_IDS[0],
    name: "Configured plan",
    description: "",
    priceAmount: 0,
    currencyCode: "USD",
    durationDays: 30,
    active: false,
    features: ["Example feature"],
    limits: {
      employees: 5,
      products: null,
      monthlyInvoices: 100,
      storage: { value: 2, unit: "GB" },
    },
    expectedVersion: 0,
    ...overrides,
  };
}

describe("validateSubscriptionPlan", () => {
  it("accepts only the three fixed slots and explicit unlimited limits", () => {
    for (const id of SUBSCRIPTION_PLAN_IDS) {
      const result = validateSubscriptionPlan(planInput({ id }));
      assert.equal(result.valid, true);
    }

    const unlimited = validateSubscriptionPlan(planInput({
      limits: { employees: null, products: null, monthlyInvoices: null, storage: null },
    }));
    assert.equal(unlimited.valid, true);
  });

  it("rejects arbitrary plan IDs and invalid usage limits", () => {
    const invalidId = validateSubscriptionPlan(planInput({ id: "plan-4" }));
    assert.equal(invalidId.valid, false);

    const invalidLimit = validateSubscriptionPlan(planInput({
      limits: { employees: -1, products: 1.5, monthlyInvoices: 0, storage: { value: -2, unit: "GB" } },
    }));
    assert.equal(invalidLimit.valid, false);
  });

  it("requires a supported currency, positive duration, and explicit status", () => {
    const invalid = validateSubscriptionPlan(planInput({
      currencyCode: "not-currency",
      durationDays: 0,
      active: "active",
    }));
    assert.equal(invalid.valid, false);
  });
});

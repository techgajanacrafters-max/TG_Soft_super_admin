import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  isPaymentMethod,
  isPaymentStatus,
  validatePaymentInput,
  generatePaymentReceiptNumber,
} from "./schema";

describe("Payment Schema & Validation", () => {
  it("recognizes supported payment methods and statuses", () => {
    assert.equal(PAYMENT_METHODS.includes("cash"), true);
    assert.equal(PAYMENT_METHODS.includes("upi"), true);
    assert.equal(PAYMENT_METHODS.includes("bank_transfer"), true);
    assert.equal(PAYMENT_METHODS.includes("other"), true);
    assert.equal(isPaymentMethod("cash"), true);
    assert.equal(isPaymentMethod("crypto"), false);

    assert.equal(PAYMENT_STATUSES.includes("completed"), true);
    assert.equal(PAYMENT_STATUSES.includes("pending"), true);
    assert.equal(PAYMENT_STATUSES.includes("failed"), true);
    assert.equal(isPaymentStatus("completed"), true);
    assert.equal(isPaymentStatus("refunded"), false);
  });

  it("validates valid payment inputs", () => {
    const valid = validatePaymentInput({
      ownerUid: "owner-12345",
      amount: 1500.5,
      currency: "INR",
      paymentMethod: "upi",
      paymentDate: "2026-11-28T10:00:00.000Z",
      transactionReference: "UPI-REF-99887766",
      notes: "Annual subscription payment via phonepe",
      status: "completed",
    });

    assert.equal(valid.valid, true);
    assert.equal(valid.value?.ownerUid, "owner-12345");
    assert.equal(valid.value?.amount, 1500.5);
    assert.equal(valid.value?.currency, "INR");
    assert.equal(valid.value?.paymentMethod, "upi");
    assert.equal(valid.value?.transactionReference, "UPI-REF-99887766");
    assert.equal(valid.value?.status, "completed");
  });

  it("rejects invalid amounts and missing required fields", () => {
    const invalidAmount = validatePaymentInput({
      ownerUid: "owner-123",
      amount: -100,
      paymentMethod: "cash",
      transactionReference: "TXN-1",
    });
    assert.equal(invalidAmount.valid, false);
    assert.ok(invalidAmount.errors.amount);

    const missingOwner = validatePaymentInput({
      ownerUid: "",
      amount: 500,
      paymentMethod: "cash",
      transactionReference: "TXN-1234",
    });
    assert.equal(missingOwner.valid, false);
    assert.ok(missingOwner.errors.ownerUid);

    const shortTxn = validatePaymentInput({
      ownerUid: "owner-1",
      amount: 500,
      paymentMethod: "cash",
      transactionReference: "ab",
    });
    assert.equal(shortTxn.valid, false);
    assert.ok(shortTxn.errors.transactionReference);
  });

  it("generates sequential receipt numbers formatted with 4-digit zero padding", () => {
    assert.equal(generatePaymentReceiptNumber(1), "0001");
    assert.equal(generatePaymentReceiptNumber(2), "0002");
    assert.equal(generatePaymentReceiptNumber(3), "0003");
    assert.equal(generatePaymentReceiptNumber(4), "0004");
    assert.equal(generatePaymentReceiptNumber(5), "0005");
    assert.equal(generatePaymentReceiptNumber(42), "0042");
    assert.equal(generatePaymentReceiptNumber(999), "0999");
    assert.equal(generatePaymentReceiptNumber(1000), "1000");
    assert.equal(generatePaymentReceiptNumber(10005), "10005");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ownerStatus, validateOwnerInput, validateOwnerPassword } from "./schema";

describe("ownerStatus", () => {
  it("requires both Firestore and Auth to agree before showing Active", () => {
    assert.equal(ownerStatus("active", false), "active");
    assert.equal(ownerStatus("inactive", false), "inactive");
    assert.equal(ownerStatus("active", true), "inactive");
    assert.equal(ownerStatus("inactive", true), "inactive");
    assert.equal(ownerStatus("pending", false), "unknown");
  });

  it("preserves legacy active profiles without an accountStatus field", () => {
    assert.equal(ownerStatus(undefined, false), "active");
    assert.equal(ownerStatus(undefined, true), "inactive");
    assert.equal(ownerStatus(undefined, null), "unknown");
  });
});

describe("validateOwnerInput", () => {
  it("normalizes the email and preserves the Flutter owner fields", () => {
    const result = validateOwnerInput({
      ownerName: "  Owner Name ",
      businessName: " TG Store ",
      email: " OWNER@EXAMPLE.COM ",
      mobileNumber: "+1 555 123 4567",
      address: " Main Road ",
    });
    assert.equal(result.valid, true);
    if (result.valid) {
      assert.equal(result.value.email, "owner@example.com");
      assert.equal("shopId" in result.value, false);
      assert.equal(result.value.address, "Main Road");
    }
  });

  it("rejects malformed or oversized owner details", () => {
    const result = validateOwnerInput({
      ownerName: "",
      businessName: "B",
      email: "not-an-email",
      mobileNumber: "x",
      address: "x".repeat(501),
    });
    assert.equal(result.valid, false);
  });
});

describe("validateOwnerPassword", () => {
  it("accepts a matching password within the allowed length", () => {
    const result = validateOwnerPassword({
      password: "A private owner password",
      confirmPassword: "A private owner password",
    });
    assert.equal(result.valid, true);
    if (result.valid) assert.equal(result.password, "A private owner password");
  });

  it("rejects short, oversized, or mismatched passwords", () => {
    assert.equal(validateOwnerPassword({ password: "short", confirmPassword: "short" }).valid, false);
    assert.equal(validateOwnerPassword({ password: "long".repeat(33), confirmPassword: "long".repeat(33) }).valid, false);
    assert.equal(validateOwnerPassword({ password: "Correct horse", confirmPassword: "Different password" }).valid, false);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getDefaultPlatformSettings,
  validatePlatformSettingsInput,
} from "./schema";

describe("Platform Settings Schema & Validation", () => {
  it("provides clean default settings", () => {
    const defaults = getDefaultPlatformSettings();
    assert.equal(defaults.applicationName, "TGSoft Super Admin");
    assert.equal(defaults.shortName, "TGSoft Admin");
    assert.equal(defaults.defaultGstRate, 0);
    assert.equal(defaults.persisted, false);
  });

  it("accepts a valid settings payload and trims whitespace", () => {
    const res = validatePlatformSettingsInput({
      applicationName: "  TGSoft Super Admin  ",
      shortName: "  TGSoft  ",
      description: "Platform portal",
      supportEmail: "support@tgsoft.in",
      supportPhone: "+91 9876543210",
      companyAddress: "Chennai, India",
      defaultGstRate: 18,
      invoiceFooterNote: "Thank you!",
    });

    assert.equal(res.valid, true);
    if (res.valid) {
      assert.equal(res.value.applicationName, "TGSoft Super Admin");
      assert.equal(res.value.shortName, "TGSoft");
      assert.equal(res.value.defaultGstRate, 18);
    }
  });

  it("rejects empty applicationName, invalid email, and unsupported GST rate", () => {
    const res = validatePlatformSettingsInput({
      applicationName: "   ",
      shortName: "",
      description: "Desc",
      supportEmail: "not-an-email",
      supportPhone: "",
      companyAddress: "",
      defaultGstRate: 15,
      invoiceFooterNote: "",
    });

    assert.equal(res.valid, false);
    if (!res.valid) {
      assert.ok(res.errors.applicationName);
      assert.ok(res.errors.shortName);
      assert.ok(res.errors.supportEmail);
      assert.ok(res.errors.defaultGstRate);
    }
  });
});

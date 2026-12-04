import { siteConfig } from "@/config/site";

export const SETTINGS_COLLECTION = "super_admin_settings";
export const SETTINGS_DOC_ID = "platform";

export const SUPPORTED_GST_RATES = [0, 5, 12, 18, 28] as const;

export interface PlatformSettings {
  applicationName: string;
  shortName: string;
  description: string;
  supportEmail: string;
  supportPhone: string;
  companyAddress: string;
  defaultGstRate: number;
  invoiceFooterNote: string;
  updatedAt: string | null;
  updatedByUid: string | null;
  updatedByEmail: string | null;
  persisted: boolean;
}

export interface PlatformSettingsInput {
  applicationName: string;
  shortName: string;
  description: string;
  supportEmail: string;
  supportPhone: string;
  companyAddress: string;
  defaultGstRate: number;
  invoiceFooterNote: string;
}

export function getDefaultPlatformSettings(): PlatformSettings {
  return {
    applicationName: siteConfig.name,
    shortName: siteConfig.shortName,
    description: siteConfig.description,
    supportEmail: "",
    supportPhone: "",
    companyAddress: "",
    defaultGstRate: 0,
    invoiceFooterNote: "Thank you for your business with TGSoft.",
    updatedAt: null,
    updatedByUid: null,
    updatedByEmail: null,
    persisted: false,
  };
}

export type SettingsValidationResult =
  | { valid: true; value: PlatformSettingsInput }
  | { valid: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validatePlatformSettingsInput(
  raw: unknown,
): SettingsValidationResult {
  if (!isRecord(raw)) {
    return {
      valid: false,
      errors: { form: "Settings payload must be a JSON object." },
    };
  }

  const errors: Record<string, string> = {};

  const applicationName =
    typeof raw.applicationName === "string" ? raw.applicationName.trim() : "";
  if (!applicationName) {
    errors.applicationName = "Application name is required.";
  } else if (applicationName.length > 80) {
    errors.applicationName = "Application name must be 80 characters or fewer.";
  }

  const shortName =
    typeof raw.shortName === "string" ? raw.shortName.trim() : "";
  if (!shortName) {
    errors.shortName = "Short name is required.";
  } else if (shortName.length > 40) {
    errors.shortName = "Short name must be 40 characters or fewer.";
  }

  const description =
    typeof raw.description === "string" ? raw.description.trim() : "";
  if (description.length > 240) {
    errors.description = "Description must be 240 characters or fewer.";
  }

  const supportEmail =
    typeof raw.supportEmail === "string" ? raw.supportEmail.trim() : "";
  if (supportEmail) {
    if (supportEmail.length > 254 || !EMAIL_RE.test(supportEmail)) {
      errors.supportEmail = "Enter a valid support email address.";
    }
  }

  const supportPhone =
    typeof raw.supportPhone === "string" ? raw.supportPhone.trim() : "";
  if (supportPhone.length > 30) {
    errors.supportPhone = "Support phone must be 30 characters or fewer.";
  }

  const companyAddress =
    typeof raw.companyAddress === "string" ? raw.companyAddress.trim() : "";
  if (companyAddress.length > 300) {
    errors.companyAddress = "Address must be 300 characters or fewer.";
  }

  const gstNum =
    typeof raw.defaultGstRate === "number"
      ? raw.defaultGstRate
      : typeof raw.defaultGstRate === "string" && raw.defaultGstRate.trim() !== ""
        ? Number(raw.defaultGstRate)
        : 0;
  if (
    !Number.isFinite(gstNum) ||
    !SUPPORTED_GST_RATES.includes(gstNum as (typeof SUPPORTED_GST_RATES)[number])
  ) {
    errors.defaultGstRate = "Default GST rate must be 0, 5, 12, 18, or 28.";
  }

  const invoiceFooterNote =
    typeof raw.invoiceFooterNote === "string" ? raw.invoiceFooterNote.trim() : "";
  if (invoiceFooterNote.length > 300) {
    errors.invoiceFooterNote = "Footer note must be 300 characters or fewer.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      applicationName,
      shortName,
      description,
      supportEmail,
      supportPhone,
      companyAddress,
      defaultGstRate: gstNum,
      invoiceFooterNote,
    },
  };
}

import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { apiError, requireSuperAdmin } from "@/lib/admin/api";
import { getAdminFirestore, getFirebaseAdminReadiness } from "@/lib/firebase/admin";
import {
  DEFAULT_SESSION_EXPIRY_MS,
  REMEMBER_ME_SESSION_EXPIRY_MS,
} from "@/lib/auth/session";
import { siteConfig } from "@/config/site";
import {
  SETTINGS_COLLECTION,
  SETTINGS_DOC_ID,
  getDefaultPlatformSettings,
  validatePlatformSettingsInput,
  type PlatformSettings,
} from "@/lib/settings/schema";

export const dynamic = "force-dynamic";

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string") return value;
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function mapDocToSettings(data: FirebaseFirestore.DocumentData | undefined): PlatformSettings {
  const defaults = getDefaultPlatformSettings();
  if (!data) return defaults;

  return {
    applicationName:
      typeof data.applicationName === "string" && data.applicationName.trim()
        ? data.applicationName.trim()
        : defaults.applicationName,
    shortName:
      typeof data.shortName === "string" && data.shortName.trim()
        ? data.shortName.trim()
        : defaults.shortName,
    description:
      typeof data.description === "string"
        ? data.description.trim()
        : defaults.description,
    supportEmail:
      typeof data.supportEmail === "string" ? data.supportEmail.trim() : "",
    supportPhone:
      typeof data.supportPhone === "string" ? data.supportPhone.trim() : "",
    companyAddress:
      typeof data.companyAddress === "string" ? data.companyAddress.trim() : "",
    defaultGstRate:
      typeof data.defaultGstRate === "number" && Number.isFinite(data.defaultGstRate)
        ? data.defaultGstRate
        : defaults.defaultGstRate,
    invoiceFooterNote:
      typeof data.invoiceFooterNote === "string"
        ? data.invoiceFooterNote.trim()
        : defaults.invoiceFooterNote,
    updatedAt: toIso(data.updatedAt),
    updatedByUid: typeof data.updatedByUid === "string" ? data.updatedByUid : null,
    updatedByEmail:
      typeof data.updatedByEmail === "string" ? data.updatedByEmail : null,
    persisted: true,
  };
}

export async function GET() {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  const db = getAdminFirestore();
  if (!db) {
    return apiError("Firebase Admin Firestore is not configured.", 503);
  }

  try {
    const snap = await db
      .collection(SETTINGS_COLLECTION)
      .doc(SETTINGS_DOC_ID)
      .get();

    const settings = snap.exists
      ? mapDocToSettings(snap.data())
      : getDefaultPlatformSettings();

    const readiness = getFirebaseAdminReadiness();

    return NextResponse.json(
      {
        settings,
        account: {
          uid: admin.uid,
          email: admin.email,
          emailVerified: Boolean(admin.emailVerified),
          role: admin.customClaims.role || "super_admin",
        },
        sessionPolicy: {
          standardDays: Math.round(DEFAULT_SESSION_EXPIRY_MS / 86_400_000),
          rememberMeDays: Math.round(REMEMBER_ME_SESSION_EXPIRY_MS / 86_400_000),
          httpOnlyCookie: true,
          revocationChecked: true,
        },
        system: {
          appVersion: siteConfig.version,
          firebaseProjectId: readiness.projectId,
          adminSdkReady: readiness.isConfigured && readiness.isCorrectProject,
          notificationsGatewayConfigured: false,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[Settings API] Failed to load settings:", err);
    return apiError("Settings could not be loaded.", 500);
  }
}

export async function PUT(request: Request) {
  const { admin, response } = await requireSuperAdmin();
  if (response || !admin) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const validation = validatePlatformSettingsInput(body);
  if (!validation.valid) {
    return NextResponse.json(
      {
        error: "Please correct the highlighted settings fields.",
        errors: validation.errors,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = getAdminFirestore();
  if (!db) {
    return apiError("Firebase Admin Firestore is not configured.", 503);
  }

  try {
    const docRef = db.collection(SETTINGS_COLLECTION).doc(SETTINGS_DOC_ID);

    await docRef.set(
      {
        ...validation.value,
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: admin.uid,
        updatedByEmail: admin.email ?? null,
      },
      { merge: true },
    );

    const updatedSnap = await docRef.get();
    const settings = mapDocToSettings(updatedSnap.data());

    return NextResponse.json(
      {
        settings,
        message: "Platform settings saved successfully.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[Settings API] Failed to save settings:", err);
    return apiError("Failed to save platform settings.", 500);
  }
}

import "server-only";

import { getApps, initializeApp, cert, applicationDefault, type App, type Credential } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import type { Storage } from "firebase-admin/storage";
import { TARGET_FIREBASE_PROJECT_ID, DISALLOWED_PROJECT_ID } from "./client";

export interface FirebaseAdminReadiness {
  isConfigured: boolean;
  projectId: string;
  isCorrectProject: boolean;
  missingKeys: string[];
  message: string;
}

let adminAppInstance: App | null = null;
let adminFirestoreInstance: Firestore | null = null;
const ADMIN_APP_NAME = "tgsoft-super-admin-admin";

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let cleaned = value.trim();
  if (cleaned.endsWith(",")) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  if (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned || undefined;
}

/**
 * Checks Firebase Admin SDK readiness without throwing exceptions.
 */
export function getFirebaseAdminReadiness(): FirebaseAdminReadiness {
  const projectId =
    cleanEnvValue(process.env.FIREBASE_ADMIN_PROJECT_ID) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) ||
    TARGET_FIREBASE_PROJECT_ID;
  const clientEmail = cleanEnvValue(process.env.FIREBASE_ADMIN_CLIENT_EMAIL);
  const privateKey = cleanEnvValue(process.env.FIREBASE_ADMIN_PRIVATE_KEY);
  const serviceAccountPath = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (projectId === DISALLOWED_PROJECT_ID) {
    return {
      isConfigured: false,
      projectId,
      isCorrectProject: false,
      missingKeys: [],
      message: `CRITICAL: Disallowed project '${DISALLOWED_PROJECT_ID}' detected in Admin SDK configuration. Must be '${TARGET_FIREBASE_PROJECT_ID}'.`,
    };
  }

  if (projectId !== TARGET_FIREBASE_PROJECT_ID) {
    return {
      isConfigured: false,
      projectId,
      isCorrectProject: false,
      missingKeys: [],
      message: `Invalid Firebase Admin project ID '${projectId}'. Expected '${TARGET_FIREBASE_PROJECT_ID}'.`,
    };
  }

  return {
    isConfigured: true,
    projectId,
    isCorrectProject: true,
    missingKeys: [],
    message:
      clientEmail && privateKey
        ? `Firebase Admin SDK configured with explicit credentials for '${TARGET_FIREBASE_PROJECT_ID}'.`
        : serviceAccountPath
          ? `Firebase Admin SDK configured with Application Default Credentials for '${TARGET_FIREBASE_PROJECT_ID}'.`
          : `Firebase Admin SDK will use Application Default Credentials for '${TARGET_FIREBASE_PROJECT_ID}'.`,
  };
}

export function isFirebaseAdminConfigured(): boolean {
  return getFirebaseAdminReadiness().isConfigured;
}

const FIREBASE_ADMIN_SCOPES = [
  "https://www.googleapis.com/auth/cloud-platform",
  "https://www.googleapis.com/auth/firebase.database",
  "https://www.googleapis.com/auth/firebase.messaging",
  "https://www.googleapis.com/auth/identitytoolkit",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const base64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function createWebCryptoServiceAccountCredential(
  clientEmail: string,
  privateKeyPem: string
): Credential {
  let cachedToken: { access_token: string; expiresAtMs: number } | null = null;
  let signingKeyPromise: Promise<CryptoKey> | null = null;

  const getSigningKey = () => {
    if (!signingKeyPromise) {
      signingKeyPromise = crypto.subtle.importKey(
        "pkcs8",
        pemToArrayBuffer(privateKeyPem),
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["sign"]
      );
    }
    return signingKeyPromise;
  };

  return {
    async getAccessToken() {
      const nowMs = Date.now();
      if (cachedToken && nowMs < cachedToken.expiresAtMs - 60_000) {
        return {
          access_token: cachedToken.access_token,
          expires_in: Math.max(1, Math.floor((cachedToken.expiresAtMs - nowMs) / 1000)),
        };
      }

      const iat = Math.floor(nowMs / 1000);
      const exp = iat + 3600;
      const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
      const payload = base64UrlEncode(
        JSON.stringify({
          iss: clientEmail,
          scope: FIREBASE_ADMIN_SCOPES,
          aud: "https://oauth2.googleapis.com/token",
          iat,
          exp,
        })
      );
      const signingInput = `${header}.${payload}`;
      const key = await getSigningKey();
      const signature = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        key,
        new TextEncoder().encode(signingInput)
      );
      const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }).toString(),
      });

      const body = (await response.json()) as {
        access_token?: string;
        expires_in?: number;
        error?: string;
        error_description?: string;
      };

      if (!response.ok || !body.access_token) {
        throw new Error(
          `OAuth2 token request failed (${response.status}): ${body.error_description || body.error || "Unknown error"}`
        );
      }

      const expiresIn = typeof body.expires_in === "number" ? body.expires_in : 3600;
      cachedToken = {
        access_token: body.access_token,
        expiresAtMs: Date.now() + expiresIn * 1000,
      };
      return { access_token: body.access_token, expires_in: expiresIn };
    },
  };
}

/**
 * Safely initializes and returns the Firebase Admin App instance.
 * Uses ADC when explicit service-account credentials are not configured.
 */
export function getAdminApp(): App | null {
  if (adminAppInstance) {
    return adminAppInstance;
  }

  const readiness = getFirebaseAdminReadiness();
  if (!readiness.isConfigured) {
    return null;
  }

  const projectId = readiness.projectId;
  const existingApps = getApps();
  const matchingApp = existingApps.find((app) => app.options.projectId === projectId);
  if (matchingApp) {
    adminAppInstance = matchingApp;
    return adminAppInstance;
  }

  const clientEmail = cleanEnvValue(process.env.FIREBASE_ADMIN_CLIENT_EMAIL);
  let privateKey = cleanEnvValue(process.env.FIREBASE_ADMIN_PRIVATE_KEY);
  const serviceAccountPath = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;

  try {
    if (clientEmail && privateKey) {
      privateKey = privateKey.replace(/\\n/g, "\n");

      const baseCredential = cert({
        projectId,
        clientEmail,
        privateKey,
      });
      const webCryptoCredential = createWebCryptoServiceAccountCredential(clientEmail, privateKey);
      baseCredential.getAccessToken = webCryptoCredential.getAccessToken;

      adminAppInstance = initializeApp({
        credential: baseCredential,
        projectId,
      });
    } else {
      if (serviceAccountPath) {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = serviceAccountPath;
      }

      adminAppInstance = initializeApp({
        credential: applicationDefault(),
        projectId,
      }, ADMIN_APP_NAME);
    }

    return adminAppInstance;
  } catch (err) {
    console.error("[Firebase Admin] Initialization failed:", err);
    return null;
  }
}

/**
 * Returns the Firebase Admin Auth instance or null if unconfigured.
 */
export function getAdminAuth(): Auth | null {
  const app = getAdminApp();
  if (!app) return null;
  return getAuth(app);
}

/**
 * Returns the Firebase Admin Firestore instance or null if unconfigured.
 */
export function getAdminFirestore(): Firestore | null {
  if (adminFirestoreInstance) return adminFirestoreInstance;
  const app = getAdminApp();
  if (!app) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { initializeFirestore, getFirestore } = require("firebase-admin/firestore") as typeof import("firebase-admin/firestore");
  try {
    adminFirestoreInstance = initializeFirestore(app, { preferRest: true });
  } catch {
    adminFirestoreInstance = getFirestore(app);
  }
  return adminFirestoreInstance;
}

/**
 * Returns the Firebase Admin Storage instance or null if unconfigured.
 */
export function getAdminStorage(): Storage | null {
  const app = getAdminApp();
  if (!app) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getStorage } = require("firebase-admin/storage") as typeof import("firebase-admin/storage");
  return getStorage(app);
}

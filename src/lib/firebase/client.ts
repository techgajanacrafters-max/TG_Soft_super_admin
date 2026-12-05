import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import type { FirebaseClientConfig, FirebaseReadinessStatus } from "@/types";

export const TARGET_FIREBASE_PROJECT_ID = "tg-soft-admin-panel";
export const DISALLOWED_PROJECT_ID = "kidscar-45c82";

const clientConfig: FirebaseClientConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

/**
 * Validates the current Firebase Web App client configuration.
 * Strictly verifies against project mismatch (such as kidscar-45c82)
 * and confirms alignment with tgsoft-b75d5.
 */
export function getFirebaseReadiness(): FirebaseReadinessStatus {
  const currentProjectId = clientConfig.projectId || "";
  const missingKeys: string[] = [];

  if (!clientConfig.apiKey) missingKeys.push("NEXT_PUBLIC_FIREBASE_API_KEY");
  if (!clientConfig.authDomain) missingKeys.push("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN");
  if (!clientConfig.projectId) missingKeys.push("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  if (!clientConfig.appId) missingKeys.push("NEXT_PUBLIC_FIREBASE_APP_ID");

  if (currentProjectId === DISALLOWED_PROJECT_ID) {
    return {
      isConfigured: false,
      projectId: currentProjectId,
      isCorrectProject: false,
      missingKeys,
      message: `CRITICAL CONFIGURATION ERROR: Disallowed project '${DISALLOWED_PROJECT_ID}' detected. Configuration must point strictly to '${TARGET_FIREBASE_PROJECT_ID}'.`,
    };
  }

  if (missingKeys.length > 0) {
    return {
      isConfigured: false,
      projectId: currentProjectId || TARGET_FIREBASE_PROJECT_ID,
      isCorrectProject: currentProjectId === TARGET_FIREBASE_PROJECT_ID,
      missingKeys,
      message: `Firebase Web App configuration pending for project '${TARGET_FIREBASE_PROJECT_ID}'. Set the missing variables in .env.local to activate client integration.`,
    };
  }

  if (currentProjectId !== TARGET_FIREBASE_PROJECT_ID) {
    return {
      isConfigured: false,
      projectId: currentProjectId,
      isCorrectProject: false,
      missingKeys: [],
      message: `Invalid Firebase project ID '${currentProjectId}'. Expected '${TARGET_FIREBASE_PROJECT_ID}'.`,
    };
  }

  return {
    isConfigured: true,
    projectId: currentProjectId,
    isCorrectProject: true,
    missingKeys: [],
    message: `Firebase Web App client ready and validated for '${TARGET_FIREBASE_PROJECT_ID}'.`,
  };
}

let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;

/**
 * Safely initializes and retrieves the Firebase client app instance.
 * Returns null if the required environment variables are not yet configured,
 * preventing build-time and runtime crashes during module staging.
 */
export function getFirebaseApp(): FirebaseApp | null {
  const readiness = getFirebaseReadiness();
  if (!readiness.isConfigured) {
    return null;
  }

  if (!firebaseAppInstance) {
    if (getApps().length > 0) {
      firebaseAppInstance = getApp();
    } else {
      firebaseAppInstance = initializeApp({
        apiKey: clientConfig.apiKey,
        authDomain: clientConfig.authDomain,
        projectId: clientConfig.projectId,
        storageBucket: clientConfig.storageBucket,
        messagingSenderId: clientConfig.messagingSenderId,
        appId: clientConfig.appId,
        measurementId: clientConfig.measurementId,
      });
    }
  }

  return firebaseAppInstance;
}

/**
 * Safely retrieves Firebase Auth client instance when configured.
 */
export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  if (!app) return null;

  if (!firebaseAuthInstance) {
    firebaseAuthInstance = getAuth(app);
  }
  return firebaseAuthInstance;
}

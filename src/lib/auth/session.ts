import "server-only";

import { cookies } from "next/headers";
import { getAdminAuth } from "@/lib/firebase/admin";
import { SESSION_COOKIE_NAME } from "./constants";
import type { SessionValidationResult, AuthenticatedAdmin } from "@/types";

export { SESSION_COOKIE_NAME };

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_SESSION_EXPIRY_MS = 5 * 60 * 1000;
const MAX_SESSION_EXPIRY_MS = 14 * DAY_MS;

export const DEFAULT_SESSION_EXPIRY_MS = getSafeSessionExpiry(
  process.env.SUPER_ADMIN_SESSION_EXPIRY_MS,
  5 * DAY_MS
);
export const REMEMBER_ME_SESSION_EXPIRY_MS = getSafeSessionExpiry(
  process.env.SUPER_ADMIN_REMEMBER_SESSION_EXPIRY_MS,
  14 * DAY_MS
);

function getSafeSessionExpiry(rawValue: string | undefined, fallbackMs: number): number {
  if (!rawValue) return fallbackMs;
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) return fallbackMs;
  return Math.min(MAX_SESSION_EXPIRY_MS, Math.max(MIN_SESSION_EXPIRY_MS, Math.floor(parsed)));
}

export interface SessionCookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax" | "strict" | "none";
  path: string;
  maxAge: number;
}

export function getSessionCookieOptions(rememberMe = false): SessionCookieOptions {
  const maxAgeMs = rememberMe ? REMEMBER_ME_SESSION_EXPIRY_MS : DEFAULT_SESSION_EXPIRY_MS;
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(maxAgeMs / 1000),
  };
}

/**
 * Verifies an ID token from the client, confirms Super Admin claims,
 * and generates a secure Firebase session cookie.
 */
export async function createAdminSessionCookie(
  idToken: string,
  rememberMe = false
): Promise<{ sessionCookie: string; options: SessionCookieOptions; admin: AuthenticatedAdmin }> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    throw new Error("CONFIG_ERROR: Firebase Admin SDK is unconfigured on the server.");
  }

  // 1. Verify ID token signature and revocation
  const decodedToken = await adminAuth.verifyIdToken(idToken, true);

  // 2. Strict Super Admin custom claim verification
  const isSuperAdmin = decodedToken.superAdmin === true;

  if (!isSuperAdmin) {
    throw new Error(
      "UNAUTHORIZED: Account does not have Super Admin privileges. Business Owners are prohibited from accessing the Super Admin platform."
    );
  }

  // 3. Create server-side session cookie
  const expiresIn = rememberMe ? REMEMBER_ME_SESSION_EXPIRY_MS : DEFAULT_SESSION_EXPIRY_MS;
  const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn });
  const options = getSessionCookieOptions(rememberMe);

  return {
    sessionCookie,
    options,
    admin: {
      uid: decodedToken.uid,
      email: decodedToken.email ?? null,
      emailVerified: decodedToken.email_verified,
      customClaims: {
        superAdmin: true,
        role: (decodedToken.role as string) || "super_admin",
      },
    },
  };
}

/**
 * Validates a Super Admin session cookie.
 * Verifies cryptographic signature, session revocation, expiration,
 * and confirms that the identity possesses the superAdmin custom claim.
 */
export async function verifySuperAdminSession(
  explicitCookie?: string
): Promise<SessionValidationResult> {
  let sessionCookie = explicitCookie;

  if (!sessionCookie) {
    try {
      const cookieStore = await cookies();
      sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    } catch {
      // In contexts where cookies() is unavailable
    }
  }

  if (!sessionCookie) {
    return {
      isValid: false,
      code: "UNAUTHENTICATED",
      error: "No active session cookie found.",
    };
  }

  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return {
      isValid: false,
      code: "CONFIG_ERROR",
      error: "Firebase Admin SDK is unconfigured on the server.",
    };
  }

  try {
    // checkRevoked: true ensures revoked sessions are immediately rejected
    const decodedClaims = await adminAuth.verifySessionCookie(sessionCookie, true);

    const isSuperAdmin = decodedClaims.superAdmin === true;

    if (!isSuperAdmin) {
      return {
        isValid: false,
        code: "UNAUTHORIZED",
        error: "Forbidden: Account lacks Super Admin custom claims.",
      };
    }

    return {
      isValid: true,
      admin: {
        uid: decodedClaims.uid,
        email: decodedClaims.email ?? null,
        emailVerified: decodedClaims.email_verified,
        customClaims: {
          superAdmin: true,
          role: (decodedClaims.role as string) || "super_admin",
        },
      },
    };
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    if (error.code === "auth/session-cookie-expired") {
      return {
        isValid: false,
        code: "SESSION_EXPIRED",
        error: "Session has expired. Please log in again.",
      };
    }
    if (error.code === "auth/session-cookie-revoked") {
      return {
        isValid: false,
        code: "SESSION_REVOKED",
        error: "Session was revoked by security policy.",
      };
    }
    return {
      isValid: false,
      code: "UNAUTHENTICATED",
      error: "Invalid or corrupt session token.",
    };
  }
}

/**
 * Revokes refresh tokens and clears the active session.
 */
export async function revokeAdminSession(explicitCookie?: string): Promise<void> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) return;

  let sessionCookie = explicitCookie;
  if (!sessionCookie) {
    try {
      const cookieStore = await cookies();
      sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    } catch {
      // Ignore
    }
  }

  if (sessionCookie) {
    try {
      const decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
      await adminAuth.revokeRefreshTokens(decoded.sub);
    } catch {
      // Ignore invalid cookie during logout
    }
  }
}

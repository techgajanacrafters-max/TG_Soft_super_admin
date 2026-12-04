import {
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";
import type { LoginCredentials, AuthApiResponse } from "@/types";

export interface ClientLoginResult {
  success: boolean;
  error?: string;
  code?: string;
  user?: {
    uid: string;
    email: string | null;
    role?: string;
  };
}

export async function loginSuperAdmin(credentials: LoginCredentials): Promise<ClientLoginResult> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return {
      success: false,
      error: "Firebase Web client is not configured. Check NEXT_PUBLIC_FIREBASE_* environment variables.",
      code: "CONFIG_ERROR",
    };
  }

  try {
    // 1. Authenticate with Firebase Authentication
    const userCredential = await signInWithEmailAndPassword(
      auth,
      credentials.email.trim(),
      credentials.password
    );

    // 2. Obtain fresh ID Token (with claims)
    const idToken = await userCredential.user.getIdToken(true);

    // 3. Send token to server for Super Admin authorization & HttpOnly session cookie creation
    const response = await fetch("/api/auth/session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        idToken,
        rememberMe: Boolean(credentials.rememberMe),
      }),
    });

    const data: AuthApiResponse = await response.json();

    if (!response.ok || !data.success) {
      // Clean up client auth state if server rejects authorization
      await signOut(auth).catch(() => {});
      return {
        success: false,
        error: data.error || "Super Admin authorization denied.",
        code: data.code || "UNAUTHORIZED",
      };
    }

    return {
      success: true,
      user: data.user,
    };
  } catch (err: unknown) {
    // Immediate cleanup on error
    await signOut(auth).catch(() => {});

    const error = err as { code?: string; message?: string };
    const errorCode = error.code || "UNKNOWN";

    let userFacingMessage = "An unexpected error occurred during authentication.";

    switch (errorCode) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        userFacingMessage = "Invalid email address or password.";
        break;
      case "auth/invalid-email":
        userFacingMessage = "Please provide a valid email address.";
        break;
      case "auth/user-disabled":
        userFacingMessage = "This administrative account has been deactivated.";
        break;
      case "auth/too-many-requests":
        userFacingMessage = "Too many failed login attempts. Access is temporarily locked. Please try again later.";
        break;
      case "auth/network-request-failed":
        userFacingMessage = "Network error. Unable to establish connection to authentication servers.";
        break;
      default:
        if (error.message?.includes("network")) {
          userFacingMessage = "Network error. Please verify your internet connection.";
        }
        break;
    }

    return {
      success: false,
      error: userFacingMessage,
      code: errorCode,
    };
  }
}

export async function logoutSuperAdmin(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // Proceed with client cleanup
  }

  const auth = getFirebaseAuth();
  if (auth) {
    try {
      await signOut(auth);
    } catch {
      // Ignore
    }
  }

  if (typeof window !== "undefined") {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/login";
  }
}

export async function requestPasswordReset(email: string): Promise<{ success: boolean; message: string; error?: string }> {
  const trimmed = email.trim();
  if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
    return {
      success: false,
      message: "Please enter a valid email address.",
      error: "INVALID_EMAIL",
    };
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    return {
      success: false,
      message: "Authentication service is temporarily unavailable.",
      error: "CONFIG_ERROR",
    };
  }

  try {
    await sendPasswordResetEmail(auth, trimmed);
    // Generic non-enumerating success message
    return {
      success: true,
      message: "If an authorized Super Admin account exists for this email address, password reset instructions have been dispatched.",
    };
  } catch (err: unknown) {
    const error = err as { code?: string };
    if (error.code === "auth/too-many-requests") {
      return {
        success: false,
        message: "Too many reset requests. Please wait a few moments before trying again.",
        error: error.code,
      };
    }
    // For user-not-found, still return the generic safe message to prevent email enumeration
    if (error.code === "auth/user-not-found" || error.code === "auth/invalid-credential") {
      return {
        success: true,
        message: "If an authorized Super Admin account exists for this email address, password reset instructions have been dispatched.",
      };
    }
    return {
      success: false,
      message: "Unable to process password reset at this moment. Please verify connectivity.",
      error: error.code,
    };
  }
}

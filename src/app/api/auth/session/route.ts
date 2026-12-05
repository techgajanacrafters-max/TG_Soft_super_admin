import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminSessionCookie, SESSION_COOKIE_NAME } from "@/lib/auth/session";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { idToken, rememberMe } = body;

    if (!idToken || typeof idToken !== "string" || idToken.length > 10000) {
      return NextResponse.json(
        { success: false, error: "Missing or invalid ID token.", code: "INVALID_CREDENTIALS" },
        { status: 400 }
      );
    }

    const { sessionCookie, options, admin } = await createAdminSessionCookie(
      idToken,
      Boolean(rememberMe)
    );

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, sessionCookie, options);

    return NextResponse.json(
      {
        success: true,
        message: "Session authenticated successfully.",
        user: {
          uid: admin.uid,
          email: admin.email,
          role: admin.customClaims.role || "super_admin",
        },
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Authentication failed.";
    const code =
      typeof err === "object" && err !== null && "code" in err && typeof err.code === "string"
        ? err.code
        : undefined;

    console.error("[Session Creation Error]", code || "UNKNOWN", message);

    if (message.startsWith("UNAUTHORIZED")) {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized: Account does not possess Super Admin privileges.",
          code: "UNAUTHORIZED",
        },
        { status: 403 }
      );
    }

    if (message.startsWith("CONFIG_ERROR")) {
      return NextResponse.json(
        {
          success: false,
          error: "Server configuration error: Firebase Admin SDK credentials are not configured.",
          code: "CONFIG_ERROR",
        },
        { status: 503 }
      );
    }

    if (code === "app/invalid-credential") {
      return NextResponse.json(
        {
          success: false,
          error: "Firebase Admin credentials could not be initialized. Check the server authentication configuration.",
          code: "CONFIG_ERROR",
        },
        { status: 503 }
      );
    }

    if (code === "auth/insufficient-permission") {
      return NextResponse.json(
        {
          success: false,
          error: "The current Firebase Admin identity is not authorized to verify this login in the configured project.",
          code: "FIREBASE_PERMISSION_DENIED",
        },
        { status: 403 }
      );
    }

    if (
      code === "auth/argument-error" ||
      code === "auth/invalid-id-token" ||
      code === "auth/id-token-expired" ||
      code === "auth/id-token-revoked"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "The login token is invalid or expired. Please sign in again.",
          code: "UNAUTHENTICATED",
        },
        { status: 401 }
      );
    }

    if (code === "auth/internal-error") {
      return NextResponse.json(
        {
          success: false,
          error: "Firebase Authentication encountered a server error while creating the session. Please retry.",
          code: "FIREBASE_AUTH_ERROR",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "Unable to create an authenticated session. Please try again or contact the administrator.",
        code: "SESSION_CREATION_FAILED",
      },
      { status: 500 }
    );
  }
}

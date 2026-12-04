import { NextResponse } from "next/server";
import { verifySuperAdminSession } from "@/lib/auth/session";

export async function GET() {
  const result = await verifySuperAdminSession();

  if (!result.isValid || !result.admin) {
    return NextResponse.json(
      {
        authenticated: false,
        error: result.error || "Unauthenticated",
        code: result.code || "UNAUTHENTICATED",
      },
      { status: 401 }
    );
  }

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        uid: result.admin.uid,
        email: result.admin.email,
        emailVerified: result.admin.emailVerified,
        role: result.admin.customClaims.role || "super_admin",
      },
    },
    { status: 200 }
  );
}

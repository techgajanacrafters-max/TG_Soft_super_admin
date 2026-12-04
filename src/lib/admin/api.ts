import { NextResponse } from "next/server";
import { verifySuperAdminSession } from "@/lib/auth/session";

export async function requireSuperAdmin() {
  const session = await verifySuperAdminSession();
  if (!session.isValid || !session.admin) {
    const status = session.code === "CONFIG_ERROR" ? 503 : 401;
    return {
      admin: null,
      response: NextResponse.json(
        { error: "Super Admin authorization is required." },
        { status, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  return {
    admin: session.admin,
    response: null,
  };
}

export function apiError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

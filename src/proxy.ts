import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth/constants";

export function proxy(request: NextRequest) {
  try {
    const { pathname } = request.nextUrl;
    const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;

    const isProtectedPath = pathname.startsWith("/admin") || pathname.startsWith("/dashboard");

    // 1. Unauthenticated user trying to access protected routes
    if (isProtectedPath && !sessionCookie) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    const cause =
      err.cause instanceof Error
        ? { name: err.cause.name, message: err.cause.message, stack: err.cause.stack }
        : err.cause !== undefined
          ? String(err.cause)
          : undefined;
    console.error("[Proxy Error]", {
      name: err.name,
      message: err.message,
      stack: err.stack,
      cause,
    });
    throw error;
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - api routes (/api/*)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!api|_next/static|_next/image|favicon.ico).*)",
  ],
};

import { NextResponse } from "next/server";
import { verifySuperAdminSession } from "@/lib/auth/session";
import { getDashboardPayload } from "@/lib/dashboard/data";
import {
  DASHBOARD_RANGE_PRESETS,
  resolveDashboardDateRange,
  type DashboardRangePreset,
} from "@/lib/dashboard/date-range";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await verifySuperAdminSession();
  if (!session.isValid || !session.admin) {
    const status = session.code === "CONFIG_ERROR" ? 503 : 401;
    return NextResponse.json(
      { error: "Super Admin authorization is required." },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(request.url);
  const rawPreset = url.searchParams.get("preset") ?? "month";
  if (!DASHBOARD_RANGE_PRESETS.includes(rawPreset as DashboardRangePreset)) {
    return NextResponse.json(
      { error: "Invalid date range preset." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const range = resolveDashboardDateRange(
      rawPreset as DashboardRangePreset,
      url.searchParams.get("from"),
      url.searchParams.get("to"),
    );
    const data = await getDashboardPayload(range);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[Dashboard API] Data query failed.", error);
    return NextResponse.json(
      { error: "Dashboard data could not be loaded." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

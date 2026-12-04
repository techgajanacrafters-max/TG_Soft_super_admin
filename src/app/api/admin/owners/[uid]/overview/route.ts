import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/admin/api";
import { getOwnerOverview, OwnerNotFoundError } from "@/lib/owners/data";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext<"/api/admin/owners/[uid]/overview">) {
  const { response } = await requireSuperAdmin();
  if (response) return response;
  const { uid } = await context.params;

  try {
    const overview = await getOwnerOverview(uid);
    return NextResponse.json(overview, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OwnerNotFoundError) {
      return NextResponse.json({ error: "Owner was not found." }, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }
    console.error("[Owner overview API] Could not load shop metrics.", error);
    return NextResponse.json({ error: "Owner overview could not be loaded." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}

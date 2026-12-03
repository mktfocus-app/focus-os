import { NextResponse } from "next/server";
import { getActor } from "@/server/auth/guard";
import { globalSearch } from "@/server/modules/dashboard/service";

export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor || !actor.permissions.has("app:access")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json(await globalSearch(actor, q.slice(0, 80)), { headers: { "Cache-Control": "no-store" } });
}

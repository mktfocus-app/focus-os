import { NextResponse } from "next/server";
import { z } from "zod";
import { getActor } from "@/server/auth/guard";
import { httpError } from "@/server/library-http";
import { clientReport, reportCsv } from "@/server/modules/reports/service";

/** Descarga del reporte de un cliente y mes en CSV (abre en Excel/Sheets). Solo con sesión y acceso al cliente. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor || !actor.permissions.has("app:access")) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  try {
    const sp = new URL(req.url).searchParams;
    const clientId = z.uuid("Cliente inválido").parse(sp.get("cliente"));
    const month = String(sp.get("mes") ?? "");
    const r = await clientReport(actor, clientId, month);
    const name = `reporte-${r.client.tradeName}-${month}`.replace(/[^a-zA-Z0-9._-]+/g, "-").toLowerCase();
    return new Response(reportCsv(r), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  } catch (e) { return httpError(e); }
}

import { NextResponse } from "next/server";
import { getActor } from "@/server/auth/guard";
import { httpError } from "@/server/library-http";
import { snapshotsFromDb } from "@/server/modules/import/plan";
import { buildTemplate, templateCsv } from "@/server/modules/import/template";

/** Plantilla con el estado ACTUAL de todos los clientes (lo que ya está y lo que falta). Solo administradores. Corta por defecto; `?completa=1` trae todos los datos pendientes. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor || !actor.permissions.has("app:access")) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  try {
    const csv = templateCsv(buildTemplate(await snapshotsFromDb(actor), new URL(req.url).searchParams.get("completa") === "1"));
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="hoja-de-datos-de-clientes.csv"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  } catch (e) { return httpError(e); }
}

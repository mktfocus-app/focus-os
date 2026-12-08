import { NextResponse } from "next/server";
import { getActor } from "@/server/auth/guard";
import { httpError } from "@/server/library-http";
import { getAssetFile } from "@/server/modules/library/service";
import { contentDisposition, detectFile } from "@/server/modules/library/files";

/** Descarga/vista de un archivo. Solo quien puede ver ese cliente; las imágenes verificadas se muestran, el resto se descarga. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor || !actor.permissions.has("app:access")) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  try {
    const { id } = await ctx.params;
    const { asset, data } = await getAssetFile(actor, id);
    // Se vuelve a verificar el contenido contra la extensión antes de servirlo.
    const det = detectFile(data, asset.name);
    const mime = det?.mime ?? "application/octet-stream";
    const inline = !!det?.inline;
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": mime, "Content-Length": String(data.length), "Content-Disposition": contentDisposition(inline ? "inline" : "attachment", asset.name),
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store",
      },
    });
  } catch (e) { return httpError(e); }
}

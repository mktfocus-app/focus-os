import { NextResponse } from "next/server";
import { getActor } from "@/server/auth/guard";
import { httpError } from "@/server/library-http";
import { uploadAsset } from "@/server/modules/library/service";
import { MAX_FILE_BYTES } from "@/server/modules/library/files";

/** Subida de archivos (multipart). Se valida el origen y se revisa el contenido del archivo, no su extensión. */
export async function POST(req: Request) {
  const actor = await getActor();
  if (!actor || !actor.permissions.has("app:access")) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  // Defensa CSRF adicional: la petición debe venir de este mismo sitio.
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_FILE_BYTES + 1024 * 1024) return NextResponse.json({ error: "El archivo es demasiado grande (máximo 10 MB)." }, { status: 413 });
  try {
    const fd = await req.formData();
    const file = fd.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Selecciona un archivo." }, { status: 400 });
    const asset = await uploadAsset(actor, {
      clientId: String(fd.get("clientId") ?? ""), brandId: String(fd.get("brandId") ?? ""), kind: String(fd.get("kind") ?? "OTRO"),
      description: String(fd.get("description") ?? "") || undefined, name: String(fd.get("name") ?? "") || undefined,
    }, { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    return NextResponse.json({ id: asset.id, name: asset.name, version: asset.version });
  } catch (e) { return httpError(e); }
}

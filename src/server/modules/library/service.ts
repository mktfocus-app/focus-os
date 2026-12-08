import { createHash } from "node:crypto";
import { z } from "zod";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { MAX_FILE_BYTES, detectFile, maxClientBytes, safeName, humanSize } from "./files";

export const ASSET_KINDS = ["LOGO", "IMAGEN", "DOCUMENTO", "VIDEO", "OTRO"] as const;
const optId = z.uuid().nullish().or(z.literal(""));

const metaInput = z.object({
  clientId: z.uuid("Selecciona un cliente"),
  brandId: optId,
  kind: z.enum(ASSET_KINDS),
  description: z.string().trim().max(500).optional(),
  name: z.string().trim().max(120).optional(),
});

/** Sube un archivo a la biblioteca de un cliente (se guarda en la base de datos). */
export async function uploadAsset(actor: Actor, raw: unknown, file: { filename: string; bytes: Uint8Array }) {
  assertCan(actor, "library:write");
  const i = metaInput.parse(raw);
  if (file.bytes.length === 0) throw new DomainError("El archivo está vacío.");
  if (file.bytes.length > MAX_FILE_BYTES) throw new DomainError(`El archivo pesa ${humanSize(file.bytes.length)}; el máximo es ${humanSize(MAX_FILE_BYTES)}. Los videos pesados se agregan como enlace.`);
  const det = detectFile(file.bytes, file.filename);
  if (!det) throw new DomainError("Tipo de archivo no permitido. Se aceptan imágenes (PNG, JPG, WEBP, GIF), PDF, Word, Excel, PowerPoint, TXT y CSV, y el contenido debe coincidir con la extensión.");
  if ((i.kind === "LOGO" || i.kind === "IMAGEN") && !det.mime.startsWith("image/")) throw new DomainError("Un logo o una imagen debe ser un archivo de imagen (PNG, JPG, WEBP o GIF).");
  if (i.kind === "VIDEO") throw new DomainError("Los videos se agregan como enlace (YouTube, Drive…), no como archivo.");
  const display = safeName(i.name || file.filename);
  return withTenant(actor.tenant, async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
    if (i.brandId && !(await tx.brand.findFirst({ where: { id: i.brandId, clientId: i.clientId } }))) throw new DomainError("La unidad de marca no pertenece al cliente.");
    const used = (await tx.creativeAsset.aggregate({ where: { clientId: i.clientId }, _sum: { sizeBytes: true } }))._sum.sizeBytes ?? 0;
    if (used + file.bytes.length > maxClientBytes()) throw new DomainError(`La biblioteca de este cliente llegaría al límite de ${humanSize(maxClientBytes())} (hoy usa ${humanSize(used)}). Elimina archivos que ya no sirvan.`);
    const version = (await tx.creativeAsset.count({ where: { clientId: i.clientId, name: display } })) + 1;
    const asset = await tx.creativeAsset.create({
      data: {
        clientId: i.clientId, brandId: i.brandId || null, name: display, storagePath: "db", mimeType: det.mime, version, kind: i.kind,
        description: i.description || null, sizeBytes: file.bytes.length, sha256: createHash("sha256").update(file.bytes).digest("hex"), uploadedById: actor.userId,
        blob: { create: { clientId: i.clientId, data: Buffer.from(file.bytes) } },
      },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: i.clientId, action: "library.uploaded", entityType: "creative_asset", entityId: asset.id, metadata: { name: display, kind: i.kind, size: file.bytes.length, version }, ip: actor.ip });
    return asset;
  });
}

const linkInput = metaInput.extend({
  name: z.string().trim().min(2, "Escribe un nombre").max(120),
  url: z.string().trim().max(500).refine((v) => /^https?:\/\/[^\s]+$/i.test(v), "El enlace debe empezar con http:// o https://"),
});

/** Registra un enlace (video pesado, carpeta de Drive, YouTube…). No se guarda ningún archivo. */
export async function addLinkAsset(actor: Actor, raw: unknown) {
  assertCan(actor, "library:write");
  const i = linkInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
    if (i.brandId && !(await tx.brand.findFirst({ where: { id: i.brandId, clientId: i.clientId } }))) throw new DomainError("La unidad de marca no pertenece al cliente.");
    const asset = await tx.creativeAsset.create({
      data: { clientId: i.clientId, brandId: i.brandId || null, name: safeName(i.name), storagePath: "link", kind: i.kind, description: i.description || null, url: i.url, uploadedById: actor.userId },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: i.clientId, action: "library.link_added", entityType: "creative_asset", entityId: asset.id, metadata: { name: asset.name, kind: i.kind }, ip: actor.ip });
    return asset;
  });
}

export async function listAssets(actor: Actor, f: { clientId?: string; kind?: string } = {}) {
  assertCan(actor, "library:read");
  return withTenant(actor.tenant, (tx) =>
    tx.creativeAsset.findMany({
      where: { ...(f.clientId ? { clientId: f.clientId } : {}), ...(f.kind ? { kind: f.kind } : {}) },
      include: { client: { select: { tradeName: true } }, brand: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }], take: 300,
    }),
  );
}

/** Espacio usado por cliente (para mostrar el límite). */
export async function libraryUsage(actor: Actor) {
  assertCan(actor, "library:read");
  const rows = await withTenant(actor.tenant, (tx) => tx.creativeAsset.groupBy({ by: ["clientId"], _sum: { sizeBytes: true }, _count: true }));
  return new Map(rows.map((r) => [r.clientId, { bytes: r._sum.sizeBytes ?? 0, files: r._count }]));
}

/** Devuelve el archivo con sus bytes, solo si el usuario puede ver ese cliente (RLS). */
export async function getAssetFile(actor: Actor, id: string) {
  assertCan(actor, "library:read");
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("Archivo no encontrado.");
  return withTenant(actor.tenant, async (tx) => {
    const a = await tx.creativeAsset.findUnique({ where: { id }, include: { blob: true } });
    if (!a || !a.blob) throw new NotFoundError("Archivo no encontrado.");
    return { asset: a, data: Buffer.from(a.blob.data) };
  });
}

export async function deleteAsset(actor: Actor, id: string) {
  assertCan(actor, "library:delete");
  return withTenant(actor.tenant, async (tx) => {
    const a = await tx.creativeAsset.findUnique({ where: { id } });
    if (!a) throw new NotFoundError("Archivo no encontrado.");
    await tx.creativeAsset.delete({ where: { id } }); // el archivo (blob) se borra en cascada
    await recordActivity(tx, { actorId: actor.userId, clientId: a.clientId, action: "library.deleted", entityType: "creative_asset", entityId: id, metadata: { name: a.name, kind: a.kind }, ip: actor.ip });
  });
}

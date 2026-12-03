import { z } from "zod";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";

const optDate = z.union([z.literal(""), z.coerce.date()]).transform((v) => (v === "" ? null : v)).nullable().optional();
const optId = z.union([z.literal(""), z.uuid()]).transform((v) => v || null).nullable().optional();

export const projectInput = z.object({
  clientId: z.uuid("Selecciona un cliente"),
  brandId: optId,
  name: z.string().trim().min(2, "El nombre es obligatorio").max(160),
  description: z.string().trim().max(2000).transform((v) => v || null).nullable().optional(),
  status: z.enum(["PLANEADO", "ACTIVO", "PAUSADO", "COMPLETADO", "CANCELADO"]).default("PLANEADO"),
  startDate: optDate,
  dueDate: optDate,
});

export async function listProjects(actor: Actor, f: { clientId?: string; status?: string } = {}) {
  assertCan(actor, "projects:read");
  return withTenant(actor.tenant, (tx) =>
    tx.project.findMany({
      where: { ...(f.clientId ? { clientId: f.clientId } : {}), ...(f.status ? { status: f.status as never } : {}) },
      include: { client: { select: { tradeName: true, slug: true } }, brand: { select: { name: true } }, _count: { select: { tasks: true } } },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    }),
  );
}

async function checkBrand(tx: Parameters<Parameters<typeof withTenant>[1]>[0], clientId: string, brandId?: string | null) {
  if (!brandId) return;
  if (!(await tx.brand.findFirst({ where: { id: brandId, clientId } }))) throw new DomainError("La unidad de marca no pertenece al cliente.");
}

export async function createProject(actor: Actor, raw: unknown) {
  assertCan(actor, "projects:write");
  const i = projectInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
    await checkBrand(tx, i.clientId, i.brandId);
    const p = await tx.project.create({
      data: { clientId: i.clientId, brandId: i.brandId ?? null, name: i.name, description: i.description ?? null, status: i.status, startDate: i.startDate ?? null, dueDate: i.dueDate ?? null },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: i.clientId, action: "project.created", entityType: "project", entityId: p.id, ip: actor.ip });
    return p;
  });
}

export async function updateProject(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "projects:write");
  const i = projectInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const before = await tx.project.findUnique({ where: { id } });
    if (!before) throw new NotFoundError("Proyecto no encontrado.");
    if (before.clientId !== i.clientId) throw new DomainError("No se puede mover un proyecto a otro cliente.");
    await checkBrand(tx, before.clientId, i.brandId);
    const p = await tx.project.update({
      where: { id },
      data: { brandId: i.brandId ?? null, name: i.name, description: i.description ?? null, status: i.status, startDate: i.startDate ?? null, dueDate: i.dueDate ?? null },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: before.clientId, action: "project.updated", entityType: "project", entityId: id, metadata: { from: before.status, to: p.status }, ip: actor.ip });
    return p;
  });
}

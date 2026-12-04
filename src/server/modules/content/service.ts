import { z } from "zod";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { invalidateForContentChange } from "../approvals/service";
import { emitEvent } from "../automations/engine";

export const CONTENT_KINDS = ["GUION", "COPY", "PARRILLA", "BRIEF_VIDEO", "BRIEF_DISENO", "ANALISIS", "PROPUESTA", "REPORTE_INTERNO"] as const;

export const contentInput = z.object({
  clientId: z.uuid(),
  projectId: z.uuid().nullish(),
  brandId: z.uuid().nullish(),
  kind: z.enum(CONTENT_KINDS),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(1).max(60000),
});

/**
 * Guarda un contenido como registro del cliente. Si el cliente es del sector salud (o exige revisión profesional),
 * nace como REQUIERE_REVISION_PROFESIONAL: nunca queda listo para publicarse sin aprobación humana.
 */
export async function createContentItem(actor: Actor, raw: unknown, meta: { agentKey?: string; runId?: string } = {}) {
  assertCan(actor, "content:write");
  const i = contentInput.parse(raw);
  const created = await withTenant(actor.tenant, async (tx) => {
    const client = await tx.client.findUnique({ where: { id: i.clientId } });
    if (!client) throw new NotFoundError("Cliente no encontrado.");
    if (i.projectId && !(await tx.project.findFirst({ where: { id: i.projectId, clientId: i.clientId } }))) throw new DomainError("El proyecto no pertenece al cliente.");
    if (i.brandId && !(await tx.brand.findFirst({ where: { id: i.brandId, clientId: i.clientId } }))) throw new DomainError("La unidad de marca no pertenece al cliente.");
    const item = await tx.contentItem.create({
      data: {
        clientId: i.clientId, projectId: i.projectId ?? null, brandId: i.brandId ?? null, kind: i.kind, title: i.title, body: i.body,
        status: client.requiresProfessionalReview ? "REQUIERE_REVISION_PROFESIONAL" : "BORRADOR",
        agentKey: meta.agentKey ?? null, runId: meta.runId ?? null,
      },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: i.clientId, action: "content.created", entityType: "content_item", entityId: item.id, metadata: { kind: i.kind, agent: meta.agentKey ?? null }, ip: actor.ip });
    return { item, clientName: client.tradeName };
  });
  await emitEvent({ type: "content.created", clientId: i.clientId, eventId: `content.created:${created.item.id}`,
    data: { cliente: created.clientName, titulo: created.item.title, tipo: created.item.kind, agente: meta.agentKey, requesterId: actor.userId, href: "/contenidos" } });
  return created.item;
}

export async function listContent(actor: Actor, f: { clientId?: string; kind?: string; status?: string } = {}) {
  assertCan(actor, "content:read");
  return withTenant(actor.tenant, (tx) =>
    tx.contentItem.findMany({
      where: { ...(f.clientId ? { clientId: f.clientId } : {}), ...(f.kind ? { kind: f.kind } : {}), ...(f.status ? { status: f.status } : {}) },
      include: { client: { select: { tradeName: true, slug: true } }, project: { select: { name: true } } },
      orderBy: { createdAt: "desc" }, take: 200,
    }),
  );
}

export async function getContent(actor: Actor, id: string) {
  assertCan(actor, "content:read");
  const item = await withTenant(actor.tenant, (tx) => tx.contentItem.findUnique({ where: { id }, include: { client: { select: { tradeName: true, slug: true } } } }));
  if (!item) throw new NotFoundError("Contenido no encontrado.");
  return item;
}

/** Regresa un contenido a borrador. Aprobarlo ya NO se hace aquí: exige una solicitud en Aprobaciones (huella de versión). */
export async function setContentStatus(actor: Actor, id: string, status: "BORRADOR" | "APROBADO") {
  assertCan(actor, "kb:approve");
  if (status === "APROBADO") throw new DomainError("Para aprobar un contenido, solicita y resuelve su aprobación en el módulo Aprobaciones.");
  return withTenant(actor.tenant, async (tx) => {
    const item = await tx.contentItem.findUnique({ where: { id }, include: { client: true } });
    if (!item) throw new NotFoundError("Contenido no encontrado.");
    await invalidateForContentChange(tx, id);
    await tx.contentItem.update({ where: { id }, data: { status: item.client.requiresProfessionalReview ? "REQUIERE_REVISION_PROFESIONAL" : "BORRADOR" } });
    await recordActivity(tx, { actorId: actor.userId, clientId: item.clientId, action: "content.reverted", entityType: "content_item", entityId: id, ip: actor.ip });
  });
}

const editInput = z.object({ title: z.string().trim().min(3).max(200), body: z.string().trim().min(1).max(60000) });

/** Edita un contenido. Si cambia el texto, las aprobaciones de la versión anterior quedan INVALIDADAS y vuelve a borrador. */
export async function updateContent(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "content:write");
  const i = editInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const item = await tx.contentItem.findUnique({ where: { id }, include: { client: true } });
    if (!item) throw new NotFoundError("Contenido no encontrado.");
    if (item.title === i.title && (item.body ?? "") === i.body) return item;
    await invalidateForContentChange(tx, id);
    const updated = await tx.contentItem.update({ where: { id }, data: { title: i.title, body: i.body, status: item.client.requiresProfessionalReview ? "REQUIERE_REVISION_PROFESIONAL" : "BORRADOR" } });
    await recordActivity(tx, { actorId: actor.userId, clientId: item.clientId, action: "content.edited", entityType: "content_item", entityId: id, ip: actor.ip });
    return updated;
  });
}

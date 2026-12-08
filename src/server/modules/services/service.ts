import { z } from "zod";
import type { Tx } from "../../db/tenant";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { SERVICE_CATALOG, SERVICE_KEYS, type ServiceKey } from "./catalog";

const input = z.object({
  clientId: z.uuid("Selecciona un cliente"),
  serviceKey: z.enum(SERVICE_KEYS),
  label: z.string().trim().max(120).optional(),
  monthlyQty: z.union([z.literal(""), z.coerce.number().int("Debe ser un número entero").min(0).max(10000)]).transform((v) => (v === "" ? null : v)).nullable().optional(),
  notes: z.string().trim().max(500).optional(),
  isExtra: z.coerce.boolean().default(false),
});

/** Crea o actualiza un servicio contratado (una fila por cliente + servicio + descripción). */
export async function upsertService(actor: Actor, raw: unknown) {
  assertCan(actor, "services:write");
  const i = input.parse(raw);
  const label = i.label ?? "";
  if (i.serviceKey === "OTRO" && label.length < 3) throw new DomainError("Describe el servicio («Otro servicio» necesita un nombre).");
  const finalLabel = i.serviceKey === "OTRO" ? label : "";
  return withTenant(actor.tenant, async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
    const where = { clientId_serviceKey_label: { clientId: i.clientId, serviceKey: i.serviceKey, label: finalLabel } };
    const before = await tx.clientService.findUnique({ where });
    const row = await tx.clientService.upsert({
      where, update: { monthlyQty: i.monthlyQty ?? null, notes: i.notes || null, isExtra: i.isExtra },
      create: { clientId: i.clientId, serviceKey: i.serviceKey, label: finalLabel, monthlyQty: i.monthlyQty ?? null, notes: i.notes || null, isExtra: i.isExtra },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: i.clientId, action: before ? "service.updated" : "service.created", entityType: "client_service", entityId: row.id, metadata: { serviceKey: i.serviceKey, before: before?.monthlyQty ?? null, after: row.monthlyQty }, ip: actor.ip });
    return row;
  });
}

export async function deleteService(actor: Actor, id: string) {
  assertCan(actor, "services:write");
  return withTenant(actor.tenant, async (tx) => {
    const s = await tx.clientService.findUnique({ where: { id } });
    if (!s) throw new NotFoundError("Servicio no encontrado.");
    await tx.clientService.delete({ where: { id } });
    await recordActivity(tx, { actorId: actor.userId, clientId: s.clientId, action: "service.deleted", entityType: "client_service", entityId: id, metadata: { serviceKey: s.serviceKey }, ip: actor.ip });
  });
}

export async function listServices(actor: Actor, f: { clientId?: string } = {}) {
  assertCan(actor, "services:read");
  return withTenant(actor.tenant, (tx) =>
    tx.clientService.findMany({ where: f.clientId ? { clientId: f.clientId } : {}, include: { client: { select: { tradeName: true } } }, orderBy: [{ client: { tradeName: "asc" } }, { serviceKey: "asc" }, { label: "asc" }] }),
  );
}

/**
 * Lo entregado en un rango por servicio MEDIBLE (null = el sistema no lo mide). Publicaciones = entradas del calendario
 * marcadas como PUBLICADO; guiones, copys y parrillas = contenidos de ese tipo creados en el rango.
 */
export async function deliveredByService(tx: Tx, clientId: string, range: { from: Date; to: Date }): Promise<Record<ServiceKey, number | null>> {
  const out = Object.fromEntries(SERVICE_KEYS.map((k) => [k, null])) as Record<ServiceKey, number | null>;
  for (const s of SERVICE_CATALOG) {
    if (!s.measure) continue;
    out[s.key] = s.measure.type === "published"
      ? await tx.contentCalendar.count({ where: { clientId, status: "PUBLICADO", scheduledAt: { gte: range.from, lt: range.to } } })
      : await tx.contentItem.count({ where: { clientId, kind: s.measure.kind, createdAt: { gte: range.from, lt: range.to } } });
  }
  return out;
}

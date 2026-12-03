import { z } from "zod";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { hasCurrentApproval } from "../approvals/service";

export const PLATFORMS = ["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "LINKEDIN", "X", "WHATSAPP", "OTRO"] as const;
export const CAL_STATUSES = ["PLANEADO", "PROGRAMADO", "PUBLICADO", "CANCELADO"] as const;
export type CalStatus = (typeof CAL_STATUSES)[number];

/** Transiciones permitidas. PUBLICADO es final y solo se marca a mano (aún no hay publicación automática). */
const NEXT: Record<CalStatus, CalStatus[]> = {
  PLANEADO: ["PROGRAMADO", "CANCELADO"],
  PROGRAMADO: ["PUBLICADO", "PLANEADO", "CANCELADO"],
  PUBLICADO: [],
  CANCELADO: ["PLANEADO"],
};

const entryInput = z.object({
  clientId: z.uuid(),
  brandId: z.uuid().nullish().or(z.literal("")),
  platform: z.enum(PLATFORMS),
  scheduledAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Fecha y hora inválidas."),
  title: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(2000).optional(),
  contentItemId: z.uuid().nullish().or(z.literal("")),
});

/** `forcePlanned`: las entradas propuestas por agentes NUNCA nacen programadas; un humano debe programarlas. */
export async function createCalendarEntry(actor: Actor, raw: unknown, opts: { forcePlanned?: boolean } = {}) {
  assertCan(actor, "calendar:write");
  const i = entryInput.parse(raw);
  const contentId = i.contentItemId || null;
  if (!contentId && !(i.title && i.title.length >= 3)) throw new DomainError("Escribe un título (mínimo 3 caracteres) o elige un contenido.");
  return withTenant(actor.tenant, async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
    if (i.brandId && !(await tx.brand.findFirst({ where: { id: i.brandId, clientId: i.clientId } }))) throw new DomainError("La unidad de marca no pertenece al cliente.");
    let status: CalStatus = "PLANEADO";
    if (contentId) {
      const item = await tx.contentItem.findFirst({ where: { id: contentId, clientId: i.clientId } });
      if (!item) throw new DomainError("El contenido no pertenece al cliente.");
      if (!opts.forcePlanned && (await hasCurrentApproval(tx, item))) status = "PROGRAMADO"; // solo piezas con aprobación vigente quedan programadas
    }
    const e = await tx.contentCalendar.create({
      data: { clientId: i.clientId, brandId: i.brandId || null, platform: i.platform, scheduledAt: new Date(i.scheduledAt), title: i.title || null, notes: i.notes || null, contentItemId: contentId, status },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: i.clientId, action: "calendar.created", entityType: "content_calendar", entityId: e.id, metadata: { status, platform: i.platform }, ip: actor.ip });
    return e;
  });
}

export async function setCalendarStatus(actor: Actor, id: string, status: CalStatus) {
  assertCan(actor, "calendar:write");
  return withTenant(actor.tenant, async (tx) => {
    const e = await tx.contentCalendar.findUnique({ where: { id }, include: { contentItem: true } });
    if (!e) throw new NotFoundError("Entrada no encontrada.");
    if (!NEXT[e.status as CalStatus]?.includes(status)) throw new DomainError(`No se puede pasar de ${e.status} a ${status}.`);
    if (status === "PROGRAMADO") {
      if (!e.contentItem) throw new DomainError("Para programar, liga primero un contenido aprobado.");
      if (!(await hasCurrentApproval(tx, e.contentItem))) throw new DomainError("Solo se pueden programar piezas con aprobación vigente. Solicítala en Aprobaciones.");
    }
    await tx.contentCalendar.update({ where: { id }, data: { status } });
    await recordActivity(tx, { actorId: actor.userId, clientId: e.clientId, action: `calendar.${status.toLowerCase()}`, entityType: "content_calendar", entityId: id, ip: actor.ip });
  });
}

/** Entradas de un mes (mes = "AAAA-MM", hora de Monterrey aproximada con margen de 1 día para no perder bordes). */
export async function listCalendar(actor: Actor, f: { clientId?: string; month: string }) {
  assertCan(actor, "calendar:read");
  const m = /^(\d{4})-(\d{2})$/.exec(f.month);
  if (!m) throw new DomainError("Mes inválido.");
  const y = Number(m[1]), mo = Number(m[2]);
  const from = new Date(Date.UTC(y, mo - 1, 1, -6)), to = new Date(Date.UTC(y, mo, 1, -6));
  return withTenant(actor.tenant, (tx) =>
    tx.contentCalendar.findMany({
      where: { scheduledAt: { gte: from, lt: to }, ...(f.clientId ? { clientId: f.clientId } : {}) },
      include: { client: { select: { tradeName: true } }, contentItem: { select: { id: true, title: true, kind: true, status: true } } },
      orderBy: { scheduledAt: "asc" }, take: 500,
    }),
  );
}

/** Contenidos con aprobación vigente (u otros) que se pueden ligar a una entrada del calendario. */
export async function linkableContent(actor: Actor, clientId: string) {
  assertCan(actor, "calendar:read");
  return withTenant(actor.tenant, (tx) =>
    tx.contentItem.findMany({ where: { clientId }, select: { id: true, title: true, kind: true, status: true }, orderBy: { createdAt: "desc" }, take: 100 }),
  );
}

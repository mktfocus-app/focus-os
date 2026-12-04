import { createHash } from "node:crypto";
import { z } from "zod";
import type { ApprovalLevel, Prisma } from "@prisma/client";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { emitEvent } from "../automations/engine";
import type { AutomationEvent } from "../automations/definitions";

type Tx = Prisma.TransactionClient;

export const APPROVAL_ACTION = "content.approve";
/** Tipos de contenido de uso interno: se aprueban solos (nivel AUTOMATICO). Todo lo demás exige decisión humana. */
const INTERNAL_KINDS = new Set(["BRIEF_VIDEO", "BRIEF_DISENO", "ANALISIS", "REPORTE_INTERNO"]);

/** Huella de la versión exacta de un contenido: si cambia el texto, la aprobación deja de valer. */
export const contentHash = (c: { kind: string; title: string; body: string | null }) =>
  createHash("sha256").update(JSON.stringify([c.kind, c.title, c.body ?? ""])).digest("hex");

/**
 * Nivel de aprobación:
 * - OBLIGATORIA: clientes de salud / asesoría (revisión profesional); la decisión exige dejar quién la hizo.
 * - REVISION: contenido para publicar (copys, guiones, parrillas, propuestas) de los demás clientes.
 * - AUTOMATICO: briefs y análisis de uso interno.
 */
export function approvalLevelFor(client: { requiresProfessionalReview: boolean }, kind: string): ApprovalLevel {
  if (client.requiresProfessionalReview) return "OBLIGATORIA";
  return INTERNAL_KINDS.has(kind) ? "AUTOMATICO" : "REVISION";
}

const baseStatus = (requiresReview: boolean) => (requiresReview ? "REQUIERE_REVISION_PROFESIONAL" : "BORRADOR");

/** Solicita la aprobación de un contenido (la hace un humano con permiso de escritura; los agentes no tienen esta herramienta). */
export async function requestContentApproval(actor: Actor, contentItemId: string) {
  assertCan(actor, "content:write");
  const events: AutomationEvent[] = [];
  const ap = await withTenant(actor.tenant, async (tx) => {
    const item = await tx.contentItem.findUnique({ where: { id: contentItemId }, include: { client: true } });
    if (!item) throw new NotFoundError("Contenido no encontrado.");
    if (!item.body?.trim()) throw new DomainError("El contenido está vacío.");
    const hash = contentHash(item);
    const existing = await tx.approval.findMany({ where: { contentItemId, actionHash: hash, status: { in: ["PENDIENTE", "APROBADA"] } } });
    if (existing.some((a) => a.status === "APROBADA")) throw new DomainError("Esta versión del contenido ya está aprobada.");
    if (existing.some((a) => a.status === "PENDIENTE")) throw new DomainError("Ya hay una solicitud de aprobación pendiente para esta versión.");

    const level = approvalLevelFor(item.client, item.kind);
    const auto = level === "AUTOMATICO";
    const ap = await tx.approval.create({
      data: {
        clientId: item.clientId, level, actionType: APPROVAL_ACTION, contentItemId,
        actionPayload: { kind: item.kind, title: item.title, agent: item.agentKey },
        actionHash: hash, actionVersion: (await tx.approval.count({ where: { contentItemId } })) + 1,
        requestedBy: actor.userId,
        ...(auto ? { status: "APROBADA", decidedAt: new Date(), decisionNote: "Aprobación automática: contenido de uso interno." } : {}),
      },
    });
    if (auto) await tx.contentItem.update({ where: { id: contentItemId }, data: { status: "APROBADO" } });
    await recordActivity(tx, { actorId: actor.userId, clientId: item.clientId, action: auto ? "approval.auto_approved" : "approval.requested", entityType: "approval", entityId: ap.id, metadata: { contentItemId, level }, ip: actor.ip });
    events.push({ type: auto ? "approval.approved" : "approval.requested", clientId: item.clientId, eventId: `${auto ? "approval.approved" : "approval.requested"}:${ap.id}`,
      data: { cliente: item.client.tradeName, titulo: item.title, tipo: item.kind, nivel: level, agente: item.agentKey ?? undefined, requesterId: actor.userId, href: "/aprobaciones" } });
    return ap;
  });
  for (const e of events) await emitEvent(e); // fuera de la transacción: una automatización fallida no afecta la aprobación
  return ap;
}

const decisionInput = z.object({ decision: z.enum(["APROBADA", "RECHAZADA"]), note: z.string().trim().max(1000).optional() });

/** Decisión humana. Solo quien tiene `approvals:decide`; el sistema nunca decide por su cuenta (salvo nivel AUTOMATICO). */
export async function decideApproval(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "approvals:decide");
  const { decision, note } = decisionInput.parse(raw);
  const events: AutomationEvent[] = [];
  const stale = await withTenant(actor.tenant, async (tx) => {
    const ap = await tx.approval.findUnique({ where: { id }, include: { contentItem: { include: { client: true } } } });
    if (!ap || !ap.contentItem) throw new NotFoundError("Solicitud no encontrada.");
    if (ap.status !== "PENDIENTE") throw new DomainError("Esta solicitud ya fue resuelta.");
    const item = ap.contentItem;
    if (contentHash(item) !== ap.actionHash) {
      // Se guarda la invalidación y el error se lanza FUERA de la transacción (si no, se revertiría).
      await tx.approval.update({ where: { id }, data: { status: "INVALIDADA", decidedAt: new Date(), decisionNote: "El contenido cambió después de la solicitud." } });
      return true;
    }
    if ((ap.level === "OBLIGATORIA" || decision === "RECHAZADA") && (note?.length ?? 0) < 5) {
      throw new DomainError(decision === "RECHAZADA" ? "Escribe el motivo del rechazo (mínimo 5 caracteres)." : "Este contenido exige revisión profesional: anota quién la realizó (mínimo 5 caracteres).");
    }
    await tx.approval.update({ where: { id }, data: { status: decision, decidedById: actor.userId, decidedAt: new Date(), decisionNote: note ?? null } });
    await tx.contentItem.update({ where: { id: item.id }, data: { status: decision === "APROBADA" ? "APROBADO" : baseStatus(item.client.requiresProfessionalReview) } });
    await recordActivity(tx, { actorId: actor.userId, clientId: ap.clientId, action: decision === "APROBADA" ? "approval.approved" : "approval.rejected", entityType: "approval", entityId: id, metadata: { contentItemId: item.id, level: ap.level }, ip: actor.ip });
    events.push({ type: decision === "APROBADA" ? "approval.approved" : "approval.rejected", clientId: ap.clientId, eventId: `approval.${decision === "APROBADA" ? "approved" : "rejected"}:${ap.id}`,
      data: { cliente: item.client.tradeName, titulo: item.title, tipo: item.kind, nivel: ap.level, nota: note, agente: item.agentKey ?? undefined, requesterId: ap.requestedBy, href: "/contenidos" } });
    return false;
  });
  if (stale) throw new DomainError("El contenido cambió después de la solicitud: ya no se puede aprobar esa versión. Solicita una nueva aprobación.");  for (const e of events) await emitEvent(e);
}

/** ¿La versión ACTUAL del contenido tiene una aprobación vigente? (huella idéntica) */
export async function hasCurrentApproval(tx: Tx, item: { id: string; kind: string; title: string; body: string | null }) {
  const n = await tx.approval.count({ where: { contentItemId: item.id, status: "APROBADA", actionHash: contentHash(item) } });
  return n > 0;
}

/** Se llama cuando cambia el texto de un contenido: invalida lo pendiente/aprobado y regresa a borrador lo programado. */
export async function invalidateForContentChange(tx: Tx, contentItemId: string) {
  await tx.approval.updateMany({ where: { contentItemId, status: { in: ["PENDIENTE", "APROBADA"] } }, data: { status: "INVALIDADA", decisionNote: "El contenido fue editado: se requiere una nueva aprobación." } });
  await tx.contentCalendar.updateMany({ where: { contentItemId, status: "PROGRAMADO" }, data: { status: "PLANEADO", notes: "Regresó a PLANEADO: el contenido fue editado y requiere nueva aprobación." } });
}

export async function listApprovals(actor: Actor, f: { clientId?: string; status?: string } = {}) {
  assertCan(actor, "approvals:read");
  return withTenant(actor.tenant, (tx) =>
    tx.approval.findMany({
      where: { ...(f.clientId ? { clientId: f.clientId } : {}), ...(f.status ? { status: f.status as never } : {}) },
      include: { client: { select: { tradeName: true } }, contentItem: { select: { id: true, title: true, kind: true, body: true, agentKey: true } } },
      orderBy: { createdAt: "desc" }, take: 200,
    }),
  );
}

export async function pendingApprovalsCount(actor: Actor) {
  assertCan(actor, "approvals:read");
  return withTenant(actor.tenant, (tx) => tx.approval.count({ where: { status: "PENDIENTE" } }));
}

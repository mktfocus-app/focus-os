import type { KbCategory, KbStatus, Prisma } from "@prisma/client";
import { withTenant, type Tx } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { isUsableAsFact, STATUS_FOR_VERIFICATION } from "./domain";
import {
  approveInput, editInput, evidenceAttachInput, evidenceRequestInput, kbEntryInput, rejectInput,
} from "./schemas";

export type KbFilters = { status?: KbStatus; category?: KbCategory; brandId?: string; q?: string };

export async function listKb(actor: Actor, clientId: string, f: KbFilters = {}) {
  assertCan(actor, "kb:read");
  return withTenant(actor.tenant, (tx) =>
    tx.kbEntry.findMany({
      where: {
        clientId,
        ...(f.status ? { status: f.status } : {}),
        ...(f.category ? { category: f.category } : {}),
        ...(f.brandId ? { brandId: f.brandId } : {}),
        ...(f.q ? { OR: [{ field: { contains: f.q, mode: "insensitive" } }, { value: { contains: f.q, mode: "insensitive" } }] } : {}),
      },
      include: { brand: { select: { name: true } } },
      orderBy: [{ category: "asc" }, { field: "asc" }],
    }),
  );
}

export async function pendingValidation(actor: Actor, clientId: string) {
  assertCan(actor, "kb:read");
  return withTenant(actor.tenant, (tx) =>
    tx.kbEntry.findMany({
      where: { clientId, status: "PENDIENTE_APROBACION" },
      include: {
        brand: { select: { name: true } },
        events: { orderBy: { createdAt: "desc" }, take: 5, include: { actor: { select: { name: true } } } },
      },
      orderBy: [{ isSensitive: "desc" }, { category: "asc" }, { field: "asc" }],
    }),
  );
}

export async function kbHistory(actor: Actor, entryId: string) {
  assertCan(actor, "kb:read");
  return withTenant(actor.tenant, (tx) =>
    tx.kbEntryEvent.findMany({ where: { entryId }, orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true } } } }),
  );
}

/**
 * Datos que un agente PUEDE afirmar en materiales publicitarios de ESTE cliente.
 * Siempre filtra por clientId: ningún agente recibe conocimiento de otro expediente.
 */
export async function getUsableFacts(actor: Actor, clientId: string) {
  assertCan(actor, "kb:read");
  return withTenant(actor.tenant, async (tx) => {
    const rows = await tx.kbEntry.findMany({
      where: { clientId, status: { in: ["CONFIRMADO_OFICIAL", "CONFIRMADO_SECUNDARIO", "PROPORCIONADO_POR_FOCUS"] }, value: { not: null } },
      orderBy: [{ category: "asc" }, { field: "asc" }],
    });
    return rows.filter((r) => isUsableAsFact(r.status));
  });
}

async function loadEntry(tx: Tx, id: string) {
  const entry = await tx.kbEntry.findUnique({ where: { id } });
  if (!entry) throw new NotFoundError("Dato no encontrado.");
  return entry;
}

async function logEvent(
  tx: Tx,
  actor: Actor,
  entry: { id: string; clientId: string },
  e: { action: Prisma.KbEntryEventCreateInput["action"]; note?: string | null; evidenceUrl?: string | null; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue },
) {
  await tx.kbEntryEvent.create({
    data: {
      entryId: entry.id, clientId: entry.clientId, actorId: actor.userId, action: e.action,
      note: e.note ?? null, evidenceUrl: e.evidenceUrl ?? null, before: e.before, after: e.after,
    },
  });
  await recordActivity(tx, {
    actorId: actor.userId, clientId: entry.clientId, action: `kb.${e.action.toLowerCase()}`,
    entityType: "kb_entry", entityId: entry.id, ip: actor.ip,
  });
}

/** Crea un dato. Solo quien puede aprobar crea datos con valor ya "Proporcionado por FOCUS"; el resto, siempre pendiente. */
export async function createKbEntry(
  actor: Actor, clientId: string, raw: unknown,
  opts: { forcePending?: boolean; source?: string; supersedesId?: string; note?: string } = {},
) {
  assertCan(actor, "kb:write");
  const input = kbEntryInput.parse(raw);
  const canApprove = actor.permissions.has("kb:approve");
  return withTenant(actor.tenant, async (tx) => {
    if (input.brandId) {
      const brand = await tx.brand.findFirst({ where: { id: input.brandId, clientId } });
      if (!brand) throw new DomainError("La unidad de marca no pertenece a este cliente.");
    }
    const autoConfirm = canApprove && !!input.value && !input.isSensitive && !opts.forcePending;
    if (opts.supersedesId && !(await tx.kbEntry.findFirst({ where: { id: opts.supersedesId, clientId } }))) {
      throw new DomainError("El dato a reemplazar no pertenece a este cliente.");
    }
    const entry = await tx.kbEntry.create({
      data: {
        supersedesId: opts.supersedesId ?? null,
        clientId, category: input.category, field: input.field, value: input.value ?? null,
        brandId: input.brandId ?? null, location: input.location ?? null, source: opts.source ?? input.source ?? "Registrado manualmente",
        sourceUrl: input.sourceUrl ?? null, isSensitive: input.isSensitive, consultedAt: new Date(),
        status: autoConfirm ? "PROPORCIONADO_POR_FOCUS" : "PENDIENTE_APROBACION",
        verificationType: autoConfirm ? "FOCUS" : "NINGUNA",
        approvedById: autoConfirm ? actor.userId : null, approvedAt: autoConfirm ? new Date() : null,
        validationNote: autoConfirm ? null : (opts.note ?? "Pendiente de validación por el administrador."),
      },
    });
    await logEvent(tx, actor, entry, { action: "CREADO", after: { field: entry.field, value: entry.value, status: entry.status } });
    return entry;
  });
}

export async function approveKbEntry(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "kb:approve");
  const input = approveInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const entry = await loadEntry(tx, id);
    if (entry.status !== "PENDIENTE_APROBACION" && entry.status !== "DESACTUALIZADO") {
      throw new DomainError("Solo se pueden aprobar datos pendientes o desactualizados.");
    }
    const value = input.value ?? entry.value;
    if (!value) throw new DomainError("No se puede aprobar un dato vacío. Edita el valor o adjunta evidencia primero.");
    if (input.verificationType !== "FOCUS" && !(entry.sourceUrl || input.evidenceUrl)) {
      throw new DomainError("Para confirmar como fuente oficial o secundaria se requiere una URL de origen o evidencia.");
    }
    const edited = input.value != null && input.value !== entry.value;
    const updated = await tx.kbEntry.update({
      where: { id },
      data: {
        value, status: STATUS_FOR_VERIFICATION[input.verificationType], verificationType: input.verificationType,
        approvedById: actor.userId, approvedAt: new Date(), validationNote: null,
        sourceUrl: entry.sourceUrl ?? input.evidenceUrl ?? null,
      },
    });
    if (edited) await logEvent(tx, actor, entry, { action: "EDITADO", before: { value: entry.value }, after: { value } });
    await logEvent(tx, actor, entry, {
      action: "APROBADO", note: input.note, evidenceUrl: input.evidenceUrl,
      before: { status: entry.status }, after: { status: updated.status },
    });
    if (entry.supersedesId) {
      await tx.kbEntry.updateMany({ where: { id: entry.supersedesId, clientId: entry.clientId }, data: { status: "DESACTUALIZADO" } });
    }
    return updated;
  });
}

export async function rejectKbEntry(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "kb:approve");
  const { note } = rejectInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const entry = await loadEntry(tx, id);
    if (entry.status === "RECHAZADO") throw new DomainError("El dato ya está rechazado.");
    const updated = await tx.kbEntry.update({
      where: { id }, data: { status: "RECHAZADO", approvedById: actor.userId, approvedAt: new Date(), validationNote: note },
    });
    await logEvent(tx, actor, entry, { action: "RECHAZADO", note, before: { status: entry.status }, after: { status: "RECHAZADO" } });
    return updated;
  });
}

/** Editar un dato confirmado lo regresa a PENDIENTE: la confirmación aplica a una versión concreta del valor. */
export async function editKbEntry(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "kb:write");
  const input = editInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const entry = await loadEntry(tx, id);
    const changed = input.value !== (entry.value ?? null) || input.field !== entry.field;
    const updated = await tx.kbEntry.update({
      where: { id },
      data: {
        field: input.field, value: input.value ?? null, source: input.source ?? entry.source,
        sourceUrl: input.sourceUrl ?? entry.sourceUrl, location: input.location ?? entry.location,
        ...(changed ? {
          status: "PENDIENTE_APROBACION" as const, verificationType: "NINGUNA" as const, approvedById: null, approvedAt: null,
          validationNote: "Editado: requiere nueva validación.",
        } : {}),
      },
    });
    await logEvent(tx, actor, entry, {
      action: "EDITADO", before: { field: entry.field, value: entry.value, status: entry.status },
      after: { field: updated.field, value: updated.value, status: updated.status },
    });
    return updated;
  });
}

export async function requestEvidence(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "kb:approve");
  const { note } = evidenceRequestInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const entry = await loadEntry(tx, id);
    await tx.kbEntry.update({ where: { id }, data: { validationNote: `Evidencia solicitada: ${note}` } });
    await logEvent(tx, actor, entry, { action: "EVIDENCIA_SOLICITADA", note });
  });
}

export async function attachEvidence(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "kb:write");
  const input = evidenceAttachInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const entry = await loadEntry(tx, id);
    await tx.kbEntry.update({ where: { id }, data: { sourceUrl: entry.sourceUrl ?? input.evidenceUrl } });
    await logEvent(tx, actor, entry, { action: "EVIDENCIA_ADJUNTADA", note: input.note, evidenceUrl: input.evidenceUrl });
  });
}

export async function markOutdated(actor: Actor, id: string, note?: string) {
  assertCan(actor, "kb:approve");
  return withTenant(actor.tenant, async (tx) => {
    const entry = await loadEntry(tx, id);
    await tx.kbEntry.update({ where: { id }, data: { status: "DESACTUALIZADO", validationNote: note ?? "Marcado como desactualizado." } });
    await logEvent(tx, actor, entry, { action: "MARCADO_DESACTUALIZADO", note, before: { status: entry.status } });
  });
}

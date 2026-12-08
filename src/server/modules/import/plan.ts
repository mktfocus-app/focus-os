import type { KbCategory, KbStatus } from "@prisma/client";
import { withTenant, type Tx } from "../../db/tenant";
import { assertCan, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { isUsableAsFact } from "../kb/domain";
import { SOCIAL_PLATFORMS, createSocialAccount, decideSocialAccount, normalizeHandle } from "../social/service";
import { serviceKeyFromText, norm, serviceLabel, type ServiceKey } from "../services/catalog";
import { upsertService } from "../services/service";
import { FICHA_FIELDS, fichaKeyFromText, resolveSection, type FichaKey, type SheetRow } from "./sheet";

type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
type Base = { row: number; client: string; clientId: string };
export type Op =
  | (Base & { kind: "ficha"; field: FichaKey; label: string; value: string; before: string | null; unchanged: boolean })
  | (Base & { kind: "social"; platform: SocialPlatform; handle: string; url: string | null; label: string | null; brandId: string | null; notes: string | null; action: "create" | "confirm" | "same"; existingId?: string })
  | (Base & { kind: "service"; serviceKey: ServiceKey; label: string; qty: number; notes: string | null; before: number | null | undefined })
  | (Base & { kind: "kb"; mode: "fill" | "confirm" | "create" | "propose" | "same"; category: KbCategory; field: string; value: string; location: string | null; brandId: string | null; source: string; sourceUrl: string | null; sensitive: boolean; entryId?: string; before?: string | null; note?: string })
  | { kind: "error"; row: number; client: string; message: string }
  | { kind: "skip"; row: number; client: string; message: string };

/** Precios, tarifas, promociones y presupuestos son datos comerciales sensibles: nunca se confirman solos. */
export const isSensitive = (category: string, field: string, already = false) =>
  already || category === "PRECIOS" || category === "PROMOCIONES" || /\b(precio|precios|tarifa|tarifas|costo|costos|presupuesto|presupuestos|descuento|descuentos|promocion|promociones|comision)\b/.test(norm(field));

const PLATFORM_ALIASES: Record<string, SocialPlatform> = { instagram: "INSTAGRAM", ig: "INSTAGRAM", facebook: "FACEBOOK", fb: "FACEBOOK", tiktok: "TIKTOK", youtube: "YOUTUBE", linkedin: "LINKEDIN", x: "X", twitter: "X", "x twitter": "X", whatsapp: "WHATSAPP", otra: "OTRO", otro: "OTRO" };
export const platformFromText = (t: string): SocialPlatform | null => PLATFORM_ALIASES[norm(t).replace(/[^a-z0-9 ]/g, "").trim()] ?? null;

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s);
const parseDate = (s: string): string | null => {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim()), dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2]!.padStart(2, "0"), dmy[1]!.padStart(2, "0")] : [];
  if (!y) return null;
  const date = new Date(`${y}-${m}-${d}T12:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== `${y}-${m}-${d}` ? null : `${y}-${m}-${d}`;
};

type Loaded = Awaited<ReturnType<typeof load>>;
async function load(actor: Actor) {
  return withTenant(actor.tenant, async (tx) => {
    const [clients, brands, entries, accounts, services] = await Promise.all([
      tx.client.findMany({ select: { id: true, tradeName: true, slug: true, legalName: true, contactName: true, contactPhone: true, contactEmail: true, startDate: true } }),
      tx.brand.findMany({ select: { id: true, name: true, clientId: true } }),
      tx.kbEntry.findMany({ select: { id: true, clientId: true, category: true, field: true, location: true, brandId: true, value: true, status: true, isSensitive: true } }),
      tx.socialAccount.findMany({ select: { id: true, clientId: true, platform: true, handle: true, status: true } }),
      tx.clientService.findMany({ select: { clientId: true, serviceKey: true, label: true, monthlyQty: true } }),
    ]);
    return { clients, brands, entries, accounts, services };
  });
}

/**
 * Convierte las filas de la hoja en una lista de cambios, SIN tocar nada. Regla de oro: un dato confirmado nunca se
 * pisa en silencio (si el valor es distinto, queda una propuesta pendiente) y los datos sensibles nunca se confirman solos.
 */
export async function buildPlan(actor: Actor, rows: SheetRow[]) {
  assertCan(actor, "import:run");
  const data = await load(actor);
  return planRows(data, rows);
}

export function planRows(data: Loaded, rows: SheetRow[]): Op[] {
  const byName = new Map<string, Loaded["clients"][number]>();
  for (const c of data.clients) { byName.set(norm(c.tradeName), c); byName.set(norm(c.slug), c); }
  // estado «virtual»: si dos filas tocan lo mismo, la segunda ve el resultado de la primera
  const entries = data.entries.map((e) => ({ ...e }));
  const accounts = data.accounts.map((a) => ({ ...a }));
  const services = data.services.map((s) => ({ ...s }));
  const today = new Date().toISOString().slice(0, 10);
  const ops: Op[] = [];

  for (const raw of rows) {
    const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v])) as SheetRow;
    const err = (message: string) => ops.push({ kind: "error", row: r.row, client: r.client, message });
    const skip = (message: string) => ops.push({ kind: "skip", row: r.row, client: r.client, message });
    if (!r.client) { err("Falta el cliente."); continue; }
    const client = byName.get(norm(r.client));
    if (!client) { err(`El cliente «${r.client}» no existe. Usa el nombre exacto: ${data.clients.map((c) => c.tradeName).join(", ")}.`); continue; }
    const sec = resolveSection(r.section);
    if (!sec) { err(`Sección «${r.section}» no reconocida.`); continue; }
    if (!r.field) { err("Falta el dato."); continue; }
    if (!r.value) { skip("Sin valor: se ignora."); continue; }
    if (r.url && !isUrl(r.url)) { err(`El enlace «${r.url}» debe empezar con http:// o https://.`); continue; }
    let brandId: string | null = null;
    if (r.brand) {
      const b = data.brands.find((x) => x.clientId === client.id && norm(x.name) === norm(r.brand));
      if (!b) { err(`La unidad de marca «${r.brand}» no existe en ${client.tradeName}.`); continue; }
      brandId = b.id;
    }
    const base = { row: r.row, client: client.tradeName, clientId: client.id };
    const source = r.source || `Proporcionado por FOCUS (hoja de datos, ${today})`;

    if (sec.type === "ficha") {
      const key = fichaKeyFromText(r.field);
      if (!key) { err(`«${r.field}» no es un dato de la ficha. Opciones: ${FICHA_FIELDS.map((f) => f.label).join(", ")}.`); continue; }
      let value = r.value;
      if (key === "contactEmail" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { err(`El correo «${value}» no es válido.`); continue; }
      if (key === "startDate") { const d = parseDate(value); if (!d) { err(`La fecha «${value}» no es válida (usa AAAA-MM-DD o DD/MM/AAAA).`); continue; } value = d; }
      const cur = key === "startDate" ? (client.startDate?.toISOString().slice(0, 10) ?? null) : (client[key] ?? null);
      ops.push({ ...base, kind: "ficha", field: key, label: FICHA_FIELDS.find((f) => f.key === key)!.label, value, before: cur, unchanged: cur === value });
      continue;
    }

    if (sec.type === "contratados") {
      const key = serviceKeyFromText(r.field);
      if (!key) { err(`«${r.field}» no es un servicio del catálogo.`); continue; }
      const q = /^\s*(\d{1,5})\b/.exec(r.value);
      if (!q) { err(`Escribe solo el número de «${r.field}» al mes (no «${r.value}»).`); continue; }
      const label = key === "OTRO" ? r.location : "";
      if (key === "OTRO" && label.length < 3) { err("«Otro servicio» necesita una descripción en la columna «Sucursal o ubicación»."); continue; }
      const cur = services.find((s) => s.clientId === client.id && s.serviceKey === key && s.label === label);
      ops.push({ ...base, kind: "service", serviceKey: key, label, qty: Number(q[1]), notes: r.notes || null, before: cur ? cur.monthlyQty : undefined });
      if (cur) cur.monthlyQty = Number(q[1]); else services.push({ clientId: client.id, serviceKey: key, label, monthlyQty: Number(q[1]) });
      continue;
    }

    if (sec.type === "redes") {
      const platform = platformFromText(r.field);
      if (!platform) { err(`«${r.field}» no es una red conocida (Instagram, Facebook, TikTok, YouTube, LinkedIn, X, WhatsApp u Otra).`); continue; }
      const handle = normalizeHandle(r.value);
      if (handle.length < 2) { err(`El usuario «${r.value}» no es válido.`); continue; }
      const url = r.url || (isUrl(r.value) ? r.value : platform === "INSTAGRAM" ? `https://www.instagram.com/${handle}/` : null);
      const cur = accounts.find((a) => a.clientId === client.id && a.platform === platform && a.handle === handle);
      const action = !cur ? "create" : cur.status === "CONFIRMADA" ? "same" : "confirm";
      ops.push({ ...base, kind: "social", platform, handle, url, label: r.location || null, brandId, notes: r.notes || null, action, existingId: cur?.id });
      if (cur) cur.status = "CONFIRMADA"; else accounts.push({ id: `virtual-${r.row}`, clientId: client.id, platform, handle, status: "CONFIRMADA" });
      continue;
    }

    // ── Dato del expediente ──
    const category = sec.category;
    const sensitive = isSensitive(category, r.field);
    const sameField = entries.filter((e) => e.clientId === client.id && e.category === category && norm(e.field) === norm(r.field));
    let cands = brandId ? sameField.filter((e) => e.brandId === brandId) : sameField;
    if (r.location) {
      const exact = cands.filter((e) => e.location && norm(e.location) === norm(r.location));
      cands = exact.length ? exact : cands.filter((e) => !e.location);
    } else if (cands.length > 1) {
      const generic = cands.filter((e) => !e.location);
      if (generic.length === 1) cands = generic;
    }
    if (cands.length > 1) { err(`«${r.field}» existe varias veces en ${client.tradeName}: indica la unidad de marca o la sucursal para saber cuál llenar.`); continue; }
    const cand = cands[0];
    const common = { ...base, kind: "kb" as const, category, field: r.field, value: r.value, location: r.location || null, brandId, source, sourceUrl: r.url || null };
    if (!cand) {
      ops.push({ ...common, mode: "create", sensitive });
      entries.push({ id: `virtual-${r.row}`, clientId: client.id, category, field: r.field, location: r.location || null, brandId, value: r.value, status: sensitive ? "PENDIENTE_APROBACION" : "PROPORCIONADO_POR_FOCUS", isSensitive: sensitive });
      continue;
    }
    const sens = isSensitive(category, cand.field, cand.isSensitive);
    const same = !!cand.value && norm(cand.value) === norm(r.value);
    const usable = isUsableAsFact(cand.status as KbStatus);
    let mode: "fill" | "confirm" | "propose" | "same";
    if (usable) mode = same ? "same" : "propose";
    else if (same) mode = sens ? "same" : "confirm";
    else mode = "fill";
    ops.push({ ...common, mode, sensitive: sens, entryId: cand.id, before: cand.value, note: mode === "same" && !usable && sens ? "dato sensible: sigue pendiente de aprobación" : undefined });
    if (mode === "fill" || mode === "confirm") { cand.value = r.value; cand.status = sens ? "PENDIENTE_APROBACION" : "PROPORCIONADO_POR_FOCUS"; }
  }
  return ops;
}

// ── Resumen para la vista previa ──
export type PlanSummary = {
  counts: Record<string, number>; perClient: { client: string; changes: number; pendingApproval: number }[];
  errors: { row: number; message: string }[]; samples: Record<string, string[]>; totalChanges: number;
};
const ckey = (o: Op) => (o.kind === "kb" ? `kb_${o.mode}` : o.kind === "social" ? `social_${o.action}` : o.kind === "ficha" ? (o.unchanged ? "ficha_same" : "ficha") : o.kind === "service" ? (o.before === o.qty ? "service_same" : "service") : o.kind);
const describe = (o: Op): string => {
  if (o.kind === "kb") return `${o.client} · ${o.field}${o.location ? ` (${o.location})` : ""}: ${o.value.slice(0, 80)}`;
  if (o.kind === "social") return `${o.client} · ${o.platform} @${o.handle}`;
  if (o.kind === "service") return `${o.client} · ${serviceLabel(o.serviceKey)}${o.label ? ` «${o.label}»` : ""}: ${o.qty} al mes`;
  if (o.kind === "ficha") return `${o.client} · ${o.label}: ${o.value}`;
  return o.message;
};
const noChange = (o: Op) => o.kind === "skip" || o.kind === "error" || (o.kind === "kb" && o.mode === "same") || (o.kind === "social" && o.action === "same") || (o.kind === "ficha" && o.unchanged) || (o.kind === "service" && o.before === o.qty);

export function summarize(ops: Op[]): PlanSummary {
  const counts: Record<string, number> = {}, samples: Record<string, string[]> = {};
  const per = new Map<string, { changes: number; pendingApproval: number }>();
  for (const o of ops) {
    const k = ckey(o);
    counts[k] = (counts[k] ?? 0) + 1;
    if (k !== "skip" && k !== "error") (samples[k] ??= []).length < 8 && samples[k]!.push(describe(o));
    if (o.kind !== "skip" && o.kind !== "error" && !noChange(o)) {
      const p = per.get(o.client) ?? { changes: 0, pendingApproval: 0 };
      p.changes++;
      if (o.kind === "kb" && (o.sensitive || o.mode === "propose")) p.pendingApproval++; // lo sensible y las propuestas quedan por aprobar
      per.set(o.client, p);
    }
  }
  return {
    counts, samples, perClient: [...per.entries()].map(([client, v]) => ({ client, ...v })).sort((a, b) => a.client.localeCompare(b.client)),
    errors: ops.filter((o) => o.kind === "error").map((o) => ({ row: o.row, message: (o as { message: string }).message })).slice(0, 200),
    totalChanges: ops.filter((o) => !noChange(o)).length,
  };
}

// ── Aplicar ──
async function logKb(tx: Tx, actor: Actor, entry: { id: string; clientId: string }, action: "CREADO" | "EDITADO" | "APROBADO", note: string, before?: object, after?: object) {
  await tx.kbEntryEvent.create({ data: { entryId: entry.id, clientId: entry.clientId, actorId: actor.userId, action, note, before, after } });
  await recordActivity(tx, { actorId: actor.userId, clientId: entry.clientId, action: `kb.${action.toLowerCase()}`, entityType: "kb_entry", entityId: entry.id, metadata: { import: true }, ip: actor.ip });
}
const NOTE = "Importación de la hoja de datos proporcionada por FOCUS.";

async function execute(actor: Actor, o: Op): Promise<void> {
  if (o.kind === "skip" || o.kind === "error") return;
  if (o.kind === "service") {
    await upsertService(actor, { clientId: o.clientId, serviceKey: o.serviceKey, label: o.label, monthlyQty: o.qty, notes: o.notes ?? undefined });
    return;
  }
  if (o.kind === "social") {
    if (o.action === "same") return;
    if (o.action === "create") await createSocialAccount(actor, { clientId: o.clientId, platform: o.platform, handle: o.handle, url: o.url ?? "", label: o.label ?? undefined, brandId: o.brandId ?? "", notes: o.notes ?? undefined }, { source: "Proporcionada por FOCUS (importación de hoja de datos)" });
    else await decideSocialAccount(actor, o.existingId!, "CONFIRMADA");
    return;
  }
  await withTenant(actor.tenant, async (tx) => {
    if (o.kind === "ficha") {
      if (o.unchanged) return;
      const value = o.field === "startDate" ? new Date(`${o.value}T12:00:00Z`) : o.value;
      await tx.client.update({ where: { id: o.clientId }, data: { [o.field]: value } });
      await recordActivity(tx, { actorId: actor.userId, clientId: o.clientId, action: "client.updated", entityType: "client", entityId: o.clientId, metadata: { import: true, field: o.field, before: o.before, after: o.value }, ip: actor.ip });
      return;
    }
    if (o.mode === "same") return;
    const now = new Date(), confirmed = !o.sensitive;
    const state = confirmed
      ? { status: "PROPORCIONADO_POR_FOCUS" as const, verificationType: "FOCUS" as const, approvedById: actor.userId, approvedAt: now, validationNote: null }
      : { status: "PENDIENTE_APROBACION" as const, verificationType: "NINGUNA" as const, approvedById: null, approvedAt: null, validationNote: "Valor proporcionado por FOCUS en la importación: requiere aprobación (dato sensible)." };
    if (o.mode === "create" || o.mode === "propose") {
      const pending = o.mode === "propose";
      const entry = await tx.kbEntry.create({
        data: {
          clientId: o.clientId, category: o.category, field: o.field, value: o.value, brandId: o.brandId, location: o.location, source: o.source, sourceUrl: o.sourceUrl,
          isSensitive: o.sensitive, consultedAt: now, supersedesId: pending ? o.entryId! : null,
          ...(pending ? { status: "PENDIENTE_APROBACION" as const, verificationType: "NINGUNA" as const, approvedById: null, approvedAt: null, validationNote: "El valor de la hoja es distinto al dato confirmado: requiere aprobación." } : state),
        },
      });
      await logKb(tx, actor, entry, "CREADO", pending ? `${NOTE} Propuesta que reemplazaría un dato confirmado.` : NOTE, undefined, { field: o.field, value: o.value, status: entry.status });
      return;
    }
    // fill / confirm: el dato existente aún no estaba confirmado
    const before = await tx.kbEntry.findUniqueOrThrow({ where: { id: o.entryId! } });
    // «confirm» = el valor ya coincidía: se conserva tal como estaba escrito; solo cambia su estado a confirmado
    const updated = await tx.kbEntry.update({
      where: { id: o.entryId! },
      data: { value: o.mode === "confirm" ? before.value : o.value, source: o.source, sourceUrl: o.sourceUrl ?? before.sourceUrl, location: o.location ?? before.location, consultedAt: now, ...state },
    });
    if (o.mode === "fill" && before.value !== o.value) await logKb(tx, actor, before, "EDITADO", NOTE, { value: before.value, status: before.status }, { value: o.value });
    if (confirmed) await logKb(tx, actor, before, "APROBADO", NOTE, { status: before.status }, { status: updated.status });
  });
}

/** Resume los servicios contratados en los dos datos del expediente que antes se llenaban a mano (solo si siguen vacíos o los puso el sistema). */
async function syncContractSummary(actor: Actor, clientId: string) {
  await withTenant(actor.tenant, async (tx) => {
    const services = await tx.clientService.findMany({ where: { clientId, monthlyQty: { not: null } }, orderBy: { serviceKey: "asc" } });
    if (!services.length) return;
    const line = (s: { serviceKey: string; label: string; monthlyQty: number | null }) => `${s.label || serviceLabel(s.serviceKey)}: ${s.monthlyQty} al mes`;
    const targets: [string, string][] = [
      ["Paquetes contratados con FOCUS", services.map(line).join("; ")],
      ["Cantidades mensuales de videos y diseños", services.filter((s) => s.serviceKey === "VIDEOS" || s.serviceKey === "DISENOS").map(line).join("; ")],
    ];
    for (const [field, text] of targets) {
      if (!text) continue;
      const e = await tx.kbEntry.findFirst({ where: { clientId, category: "CONTRATACION_FOCUS", field } });
      if (!e || (e.value && e.source !== "Servicios contratados (sistema)")) continue;
      const updated = await tx.kbEntry.update({ where: { id: e.id }, data: { value: text, source: "Servicios contratados (sistema)", status: "PROPORCIONADO_POR_FOCUS", verificationType: "FOCUS", approvedById: actor.userId, approvedAt: new Date(), validationNote: null } });
      await logKb(tx, actor, updated, "EDITADO", "Resumen generado desde Servicios contratados.", { value: e.value }, { value: text });
    }
  });
}

export type ApplyResult = { applied: number; unchanged: number; failed: { row: number; message: string }[]; skipped: number; errors: number };

/** Aplica la hoja. Vuelve a planear todo desde cero (nunca confía en una vista previa anterior) y cada cambio es independiente. */
export async function applyImport(actor: Actor, rows: SheetRow[]): Promise<ApplyResult> {
  assertCan(actor, "import:run");
  const ops = await buildPlan(actor, rows);
  const res: ApplyResult = { applied: 0, unchanged: 0, failed: [], skipped: 0, errors: 0 };
  const servicesTouched = new Set<string>();
  for (const o of ops) {
    if (o.kind === "skip") { res.skipped++; continue; }
    if (o.kind === "error") { res.errors++; continue; }
    if (noChange(o)) { res.unchanged++; continue; }
    try { await execute(actor, o); res.applied++; if (o.kind === "service") servicesTouched.add(o.clientId); }
    catch (e) { res.failed.push({ row: o.row, message: e instanceof Error ? e.message : "Error desconocido" }); }
  }
  for (const id of servicesTouched) await syncContractSummary(actor, id);
  await recordActivity(null, { actorId: actor.userId, action: "import.applied", metadata: { applied: res.applied, unchanged: res.unchanged, failed: res.failed.length, errors: res.errors }, ip: actor.ip });
  return res;
}

// ── Plantilla a partir de la base de datos (estado actual) ──
import type { Snapshot } from "./template";
export async function snapshotsFromDb(actor: Actor): Promise<Snapshot[]> {
  assertCan(actor, "import:run");
  return withTenant(actor.tenant, async (tx) => {
    const clients = await tx.client.findMany({ orderBy: { tradeName: "asc" }, include: {
      kbEntries: { include: { brand: { select: { name: true } } }, orderBy: [{ category: "asc" }, { field: "asc" }] },
      socialAccounts: { where: { status: { not: "RECHAZADA" } } }, clientServices: true,
    } });
    return clients.map((c) => ({
      name: c.tradeName,
      entries: c.kbEntries.filter((e) => e.status !== "RECHAZADO" && e.status !== "DESACTUALIZADO").map((e) => ({ category: e.category, field: e.field, location: e.location, brand: e.brand?.name ?? null, value: e.value, usable: isUsableAsFact(e.status) })),
      accounts: c.socialAccounts.map((a) => ({ platform: a.platform, handle: a.handle, label: a.label, url: a.url, confirmed: a.status === "CONFIRMADA" })),
      services: c.clientServices.map((s) => ({ serviceKey: s.serviceKey, label: s.label, monthlyQty: s.monthlyQty })),
      ficha: { legalName: c.legalName, contactName: c.contactName, contactPhone: c.contactPhone, contactEmail: c.contactEmail, startDate: c.startDate?.toISOString().slice(0, 10) ?? null },
    }));
  });
}

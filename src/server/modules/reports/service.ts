import type { Tx } from "../../db/tenant";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { SERVICE_CATALOG, serviceLabel } from "../services/catalog";
import { deliveredByService } from "../services/service";

/**
 * Reportes internos por cliente y mes. Se calculan EN VIVO con los datos del sistema (no se guarda una copia): lo producido,
 * aprobado, programado, las tareas, el expediente y la actividad de los agentes. Las métricas de redes (alcance,
 * interacciones, anuncios) NO aparecen porque aún no hay conexión con Meta: no se inventan.
 * Los meses se cortan en hora de Monterrey (UTC-6 fijo desde 2022).
 */
const TZ_OFFSET_H = 6;
const OPEN = ["PENDIENTE", "EN_PROCESO", "EN_REVISION", "CORRECCIONES", "APROBADA"] as const;

export type Range = { from: Date; to: Date };
export function parseMonth(month: string) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new DomainError("Mes inválido. Usa el formato AAAA-MM.");
  return { y: Number(m[1]), mo: Number(m[2]) };
}
export function monthRange(month: string): Range {
  const { y, mo } = parseMonth(month);
  return { from: new Date(Date.UTC(y, mo - 1, 1, TZ_OFFSET_H)), to: new Date(Date.UTC(y, mo, 1, TZ_OFFSET_H)) };
}
export function shiftMonth(month: string, delta: number) {
  const { y, mo } = parseMonth(month);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export const monthLabel = (month: string) => {
  const { y, mo } = parseMonth(month);
  const s = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, mo - 1, 1)));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const within = (r: Range) => ({ gte: r.from, lt: r.to });
const tally = <K extends string>(rows: { key: K; n: number }[]) => Object.fromEntries(rows.map((r) => [r.key, r.n])) as Record<K, number>;

/** Cifras de un cliente en un rango de fechas. */
async function core(tx: Tx, clientId: string, r: Range) {
  const [byKind, byAgent, requested, decided, calendar, tasksCreated, tasksCompleted, kbApproved, runs, files] = await Promise.all([
    tx.contentItem.groupBy({ by: ["kind"], where: { clientId, createdAt: within(r) }, _count: true }),
    tx.contentItem.groupBy({ by: ["agentKey"], where: { clientId, createdAt: within(r) }, _count: true }),
    tx.approval.count({ where: { clientId, createdAt: within(r) } }),
    tx.approval.findMany({ where: { clientId, decidedAt: within(r), status: { in: ["APROBADA", "RECHAZADA"] }, decidedById: { not: null } }, select: { status: true, createdAt: true, decidedAt: true } }),
    tx.contentCalendar.groupBy({ by: ["status", "platform"], where: { clientId, scheduledAt: within(r) }, _count: true }),
    tx.task.count({ where: { clientId, createdAt: within(r) } }),
    tx.task.count({ where: { clientId, completedAt: within(r) } }),
    // Se cuentan las aprobaciones REALES del historial; los datos precargados al inicio (plantilla) no son validaciones del mes.
    tx.kbEntryEvent.count({ where: { clientId, action: "APROBADO", createdAt: within(r) } }),
    tx.agentRun.groupBy({ by: ["agentKey", "status"], where: { clientId, createdAt: within(r) }, _count: true, _sum: { inputTokens: true, outputTokens: true } }),
    tx.creativeAsset.count({ where: { clientId, createdAt: within(r) } }),
  ]);
  const hours = decided.map((d) => (d.decidedAt!.getTime() - d.createdAt.getTime()) / 3600_000);
  const calByStatus: Record<string, number> = {}, calByPlatform: Record<string, number> = {};
  for (const c of calendar) { calByStatus[c.status] = (calByStatus[c.status] ?? 0) + c._count; if (c.status !== "CANCELADO") calByPlatform[c.platform] = (calByPlatform[c.platform] ?? 0) + c._count; }
  const agentRuns = new Map<string, { runs: number; completed: number; failed: number; tokens: number }>();
  for (const x of runs) {
    const k = x.agentKey ?? "—";
    const a = agentRuns.get(k) ?? { runs: 0, completed: 0, failed: 0, tokens: 0 };
    a.runs += x._count; a.tokens += (x._sum.inputTokens ?? 0) + (x._sum.outputTokens ?? 0);
    if (x.status === "COMPLETED") a.completed += x._count; if (x.status === "FAILED") a.failed += x._count;
    agentRuns.set(k, a);
  }
  const contentsByKind = tally(byKind.map((x) => ({ key: x.kind, n: x._count })));
  const fromAgents = byAgent.filter((x) => x.agentKey).reduce((n, x) => n + x._count, 0);
  const total = Object.values(contentsByKind).reduce((a, b) => a + b, 0);
  return {
    contents: { total, byKind: contentsByKind, fromAgents, manual: total - fromAgents },
    approvals: { requested, approved: decided.filter((d) => d.status === "APROBADA").length, rejected: decided.filter((d) => d.status === "RECHAZADA").length, avgHours: hours.length ? hours.reduce((a, b) => a + b, 0) / hours.length : null },
    calendar: { total: Object.values(calByStatus).reduce((a, b) => a + b, 0), byStatus: calByStatus, byPlatform: calByPlatform, published: calByStatus["PUBLICADO"] ?? 0 },
    tasks: { created: tasksCreated, completed: tasksCompleted },
    kbApproved,
    agents: [...agentRuns.entries()].map(([agentKey, v]) => ({ agentKey, ...v })).sort((a, b) => b.runs - a.runs),
    files,
  };
}
export type Core = Awaited<ReturnType<typeof core>>;

export async function clientReport(actor: Actor, clientId: string, month: string) {
  assertCan(actor, "reports:read");
  const cur = monthRange(month), prev = monthRange(shiftMonth(month, -1));
  const now = new Date();
  return withTenant(actor.tenant, async (tx) => {
    const client = await tx.client.findUnique({ where: { id: clientId }, select: { id: true, tradeName: true, sector: true, requiresProfessionalReview: true } });
    if (!client) throw new NotFoundError("Cliente no encontrado.");
    const [current, previous, openTasks, overdue, pendingApprovals, pendingKb, sensitiveKb, accounts, inProduction, contents, entries, done, serviceRows, deliveredNow] = await Promise.all([
      core(tx, clientId, cur), core(tx, clientId, prev),
      tx.task.count({ where: { clientId, status: { in: [...OPEN] } } }),
      tx.task.count({ where: { clientId, status: { in: [...OPEN] }, dueDate: { lt: now } } }),
      tx.approval.count({ where: { clientId, status: "PENDIENTE" } }),
      tx.kbEntry.count({ where: { clientId, status: "PENDIENTE_APROBACION" } }),
      tx.kbEntry.count({ where: { clientId, status: "PENDIENTE_APROBACION", isSensitive: true } }),
      tx.socialAccount.count({ where: { clientId, status: "CONFIRMADA" } }),
      tx.contentItem.count({ where: { clientId, status: { not: "APROBADO" } } }),
      tx.contentItem.findMany({ where: { clientId, createdAt: within(cur) }, select: { id: true, title: true, kind: true, status: true, agentKey: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 100 }),
      tx.contentCalendar.findMany({ where: { clientId, scheduledAt: within(cur) }, select: { id: true, title: true, platform: true, status: true, scheduledAt: true, contentItem: { select: { title: true } } }, orderBy: { scheduledAt: "asc" }, take: 100 }),
      tx.task.findMany({ where: { clientId, completedAt: within(cur) }, select: { id: true, number: true, title: true, completedAt: true, department: { select: { name: true } } }, orderBy: { completedAt: "asc" }, take: 100 }),
      tx.clientService.findMany({ where: { clientId }, orderBy: [{ serviceKey: "asc" }, { label: "asc" }] }),
      deliveredByService(tx, clientId, cur),
    ]);
    // Contratado vs entregado: solo los servicios que el sistema puede medir llevan cifra de entrega (los demás: null).
    const order = SERVICE_CATALOG.map((s) => s.key as string);
    const contracted = serviceRows.sort((a, b) => order.indexOf(a.serviceKey) - order.indexOf(b.serviceKey)).map((s) => ({
      serviceKey: s.serviceKey, label: s.label || serviceLabel(s.serviceKey), qty: s.monthlyQty, delivered: s.label ? null : deliveredNow[s.serviceKey as keyof typeof deliveredNow] ?? null,
    }));
    return {
      client, month, label: monthLabel(month), previousLabel: monthLabel(shiftMonth(month, -1)), current, previous,
      contracted, now: { openTasks, overdue, pendingApprovals, pendingKb, sensitiveKb, accounts, inProduction },
      lists: { contents, entries, done },
      generatedAt: now,
    };
  });
}
export type ClientReport = Awaited<ReturnType<typeof clientReport>>;

/** Frases del resumen, redactadas con reglas fijas (sin IA): cada cifra sale de los datos. */
export function summaryLines(r: ClientReport): string[] {
  const c = r.current, p = r.previous, out: string[] = [];
  const delta = (a: number, b: number) => (b === 0 ? (a === 0 ? "" : " (el mes anterior no hubo)") : a === b ? " (igual que el mes anterior)" : ` (${a > b ? "+" : ""}${Math.round(((a - b) / b) * 100)} % frente al mes anterior)`);
  out.push(`Contenidos: se produjeron ${c.contents.total}${delta(c.contents.total, p.contents.total)}; ${c.contents.fromAgents} los generó un agente IA y ${c.contents.manual} se capturaron a mano.`);
  const decided = c.approvals.approved + c.approvals.rejected;
  out.push(decided ? `Aprobaciones: se resolvieron ${decided} (${c.approvals.approved} aprobadas, ${c.approvals.rejected} rechazadas)${c.approvals.avgHours !== null ? `; el tiempo promedio de decisión fue de ${c.approvals.avgHours < 1 ? "menos de 1 hora" : c.approvals.avgHours < 48 ? `${c.approvals.avgHours.toFixed(1)} horas` : `${(c.approvals.avgHours / 24).toFixed(1)} días`}` : ""}.` : "Aprobaciones: no se resolvió ninguna este mes.");
  out.push(c.calendar.total ? `Calendario: ${c.calendar.total} entradas en el mes; ${c.calendar.published} marcadas como publicadas, ${c.calendar.byStatus["PROGRAMADO"] ?? 0} programadas y ${c.calendar.byStatus["PLANEADO"] ?? 0} aún planeadas.` : "Calendario: no hubo entradas este mes.");
  out.push(`Tareas: se completaron ${c.tasks.completed}${delta(c.tasks.completed, p.tasks.completed)} y se crearon ${c.tasks.created}. Hoy hay ${r.now.openTasks} abiertas${r.now.overdue ? `, ${r.now.overdue} atrasadas` : ""}.`);
  if (r.now.pendingApprovals || r.now.pendingKb) out.push(`Pendientes de decisión humana: ${r.now.pendingApprovals} aprobaciones y ${r.now.pendingKb} datos del expediente${r.now.sensitiveKb ? ` (${r.now.sensitiveKb} sensibles: precios o promociones)` : ""}.`);
  const measurable = r.contracted.filter((x) => x.qty != null && x.delivered != null);
  if (measurable.length) out.push(`Contratado vs entregado: ${measurable.map((x) => `${x.label.split(" (")[0]} ${x.delivered} de ${x.qty}`).join("; ")}.`);
  else if (r.contracted.length === 0) out.push("Servicios contratados: aún no están definidos para este cliente.");
  out.push("Métricas de redes (alcance, interacciones, anuncios): no disponibles; requieren conectar las cuentas con Meta/TikTok.");
  return out;
}

/** Comparativo de todos los clientes visibles en un mes. */
export async function agencyReport(actor: Actor, month: string) {
  assertCan(actor, "reports:read");
  const r = monthRange(month);
  const now = new Date();
  return withTenant(actor.tenant, async (tx) => {
    const [clients, contents, decided, calendar, tasksDone, runs, openT, overdueT, pendA] = await Promise.all([
      tx.client.findMany({ select: { id: true, tradeName: true, status: true }, orderBy: { tradeName: "asc" } }),
      tx.contentItem.groupBy({ by: ["clientId"], where: { createdAt: within(r) }, _count: true }),
      tx.approval.groupBy({ by: ["clientId"], where: { decidedAt: within(r), status: { in: ["APROBADA", "RECHAZADA"] }, decidedById: { not: null } }, _count: true }),
      tx.contentCalendar.groupBy({ by: ["clientId", "status"], where: { scheduledAt: within(r) }, _count: true }),
      tx.task.groupBy({ by: ["clientId"], where: { completedAt: within(r) }, _count: true }),
      tx.agentRun.groupBy({ by: ["clientId"], where: { createdAt: within(r), clientId: { not: null } }, _count: true }),
      tx.task.groupBy({ by: ["clientId"], where: { status: { in: [...OPEN] } }, _count: true }),
      tx.task.groupBy({ by: ["clientId"], where: { status: { in: [...OPEN] }, dueDate: { lt: now } }, _count: true }),
      tx.approval.groupBy({ by: ["clientId"], where: { status: "PENDIENTE" }, _count: true }),
    ]);
    const m = (rows: { clientId: string | null; _count: number }[]) => new Map(rows.map((x) => [x.clientId, x._count]));
    const [mc, md, mt, mr, mo, mv, mp] = [m(contents), m(decided), m(tasksDone), m(runs), m(openT), m(overdueT), m(pendA)];
    const cal = (id: string, s: string) => calendar.find((x) => x.clientId === id && x.status === s)?._count ?? 0;
    return clients.map((c) => ({
      id: c.id, name: c.tradeName, status: c.status,
      contents: mc.get(c.id) ?? 0, decided: md.get(c.id) ?? 0, published: cal(c.id, "PUBLICADO"), scheduled: cal(c.id, "PROGRAMADO"),
      tasksDone: mt.get(c.id) ?? 0, agentRuns: mr.get(c.id) ?? 0, openTasks: mo.get(c.id) ?? 0, overdue: mv.get(c.id) ?? 0, pendingApprovals: mp.get(c.id) ?? 0,
    }));
  });
}

/** Valor seguro para CSV: evita que Excel interprete una celda como fórmula y escapa comillas y saltos. */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function reportCsv(r: ClientReport): string {
  const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Monterrey", dateStyle: "short", timeStyle: "short" }).format(d) : "");
  const rows: unknown[][] = [["Tipo", "Fecha", "Título", "Estado", "Plataforma / Tipo / Departamento", "Origen"]];
  for (const c of r.lists.contents) rows.push(["Contenido", fmt(c.createdAt), c.title, c.status, c.kind, c.agentKey ?? "manual"]);
  for (const e of r.lists.entries) rows.push(["Publicación", fmt(e.scheduledAt), e.title ?? e.contentItem?.title ?? "", e.status, e.platform, ""]);
  for (const t of r.lists.done) rows.push(["Tarea completada", fmt(t.completedAt), `T-${String(t.number).padStart(4, "0")} ${t.title}`, "COMPLETADA", t.department?.name ?? "", ""]);
  return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

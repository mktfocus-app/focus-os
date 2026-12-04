import { Prisma } from "@prisma/client";
import { prisma } from "../../db/client";
import type { Tx } from "../../db/tenant";
import type { Actor } from "../../auth/actor";
import { createTask } from "../tasks/service";
import { actionSchema, conditionSchema, matchesCondition, render, type Action, type AutomationEvent, type EventData } from "./definitions";

const PAUSE_KEY = "automations.paused";
/** Tope por regla y hora: evita que una regla mal hecha inunde de tareas o avisos. */
export const RATE_LIMIT_PER_HOUR = 50;

export async function isAutomationsPaused() {
  const s = await prisma.systemSetting.findUnique({ where: { key: PAUSE_KEY } });
  return s?.value === true;
}
export async function setAutomationsPaused(paused: boolean, userId: string) {
  await prisma.systemSetting.upsert({ where: { key: PAUSE_KEY }, update: { value: paused, updatedById: userId }, create: { key: PAUSE_KEY, value: paused, updatedById: userId } });
}

/** El motor trabaja con contexto no restringido, pero cada acción usa un actor con permisos mínimos. */
async function asSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`; return fn(tx); }, { timeout: 20000 });
}

/** Actor de una automatización: la identidad es la de quien creó la regla, pero solo con el permiso estrictamente necesario. */
function automationActor(userId: string, permissions: string[]): Actor {
  return { userId, name: "Automatización", email: "", roleKey: "AUTOMATION", permissions: new Set(permissions), tenant: { unrestricted: true, clientIds: [] } };
}

type Outcome = { status: "EXITOSA" | "OMITIDA" | "FALLIDA"; message: string };

async function recipientIds(tx: Tx, a: Extract<Action, { type: "notify" }>, ev: AutomationEvent): Promise<string[]> {
  // Nunca se avisa a quien no tenga acceso al cliente del evento.
  const access = { isActive: true, OR: [{ role: { allClients: true } }, { clientAccess: { some: { clientId: ev.clientId } } }] };
  let where: Prisma.UserWhereInput;
  if (a.target === "admins") where = { ...access, role: { key: "ADMIN" } };
  else if (a.target === "role") where = { ...access, role: { key: a.role ?? "" } };
  else {
    const id = a.target === "assignee" ? ev.data.assigneeId : ev.data.requesterId;
    if (!id) return [];
    where = { ...access, id };
  }
  return (await tx.user.findMany({ where, select: { id: true } })).map((u) => u.id);
}

async function runAction(rule: { name: string; createdById: string | null }, action: Action, ev: AutomationEvent): Promise<Outcome> {
  const d: EventData = ev.data;
  if (action.type === "create_task") {
    if (!rule.createdById) throw new Error("La regla no tiene un responsable (creador) para crear tareas.");
    const dept = action.departmentKey ? await prisma.department.findUnique({ where: { key: action.departmentKey } }) : null;
    const assigneeId = action.assignee === "assignee" ? d.assigneeId : action.assignee === "requester" ? d.requesterId : null;
    const due = action.dueInDays != null ? new Date(Date.now() + action.dueInDays * 86400000).toISOString().slice(0, 10) : "";
    const t = await createTask(automationActor(rule.createdById, ["tasks:write"]), {
      clientId: ev.clientId, departmentId: dept?.id ?? null, assigneeId: assigneeId ?? null, priority: action.priority, dueDate: due,
      title: render(action.title, d).slice(0, 200),
      description: `${render(action.description ?? "", d)}\n\n(Creada por la automatización «${rule.name}»)`.trim(),
    });
    return { status: "EXITOSA", message: `Tarea T-${String(t.number).padStart(4, "0")} creada.` };
  }
  return asSystem(async (tx) => {
    const ids = await recipientIds(tx, action, ev);
    if (!ids.length) return { status: "OMITIDA" as const, message: "Sin destinatarios con acceso a este cliente." };
    await tx.notification.createMany({
      data: ids.map((userId) => ({ userId, clientId: ev.clientId, title: render(action.title, d).slice(0, 200), body: render(action.body ?? "", d).slice(0, 1000) || null, href: action.href || d.href || null })),
    });
    return { status: "EXITOSA" as const, message: `Aviso enviado a ${ids.length} persona(s).` };
  });
}

/**
 * Procesa un evento: busca las reglas activas que le corresponden, evita duplicados (una ejecución por regla + evento)
 * y ejecuta la acción. NUNCA lanza: un fallo de una automatización no debe romper la operación que la originó.
 */
export async function emitEvent(ev: AutomationEvent): Promise<{ executed: number }> {
  try {
    if (await isAutomationsPaused()) return { executed: 0 };
    const rules = await asSystem((tx) => tx.automationRule.findMany({ where: { event: ev.type, isActive: true, OR: [{ clientId: null }, { clientId: ev.clientId }] } }));
    let executed = 0;
    for (const rule of rules) {
      const cond = conditionSchema.safeParse(rule.condition ?? {});
      if (!cond.success || !matchesCondition(cond.data, ev.data)) continue;
      // con contexto del sistema: las tablas de automatizaciones tienen RLS y sin contexto devolverían siempre 0
      const recent = await asSystem((tx) => tx.automationExecution.count({ where: { ruleId: rule.id, createdAt: { gte: new Date(Date.now() - 3600_000) } } }));
      let exec;
      try {
        exec = await asSystem((tx) => tx.automationExecution.create({
          data: { ruleId: rule.id, clientId: ev.clientId, eventId: ev.eventId, status: recent >= RATE_LIMIT_PER_HOUR ? "OMITIDA" : "EN_EJECUCION", attempts: 1, startedAt: new Date() },
        }));
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // ya se procesó este evento para esta regla
        throw e;
      }
      let outcome: Outcome;
      if (recent >= RATE_LIMIT_PER_HOUR) outcome = { status: "OMITIDA", message: `Omitida: la regla alcanzó el tope de ${RATE_LIMIT_PER_HOUR} ejecuciones por hora.` };
      else {
        try { outcome = await runAction(rule, actionSchema.parse(rule.action), ev); }
        catch (e) { outcome = { status: "FALLIDA", message: `Error: ${e instanceof Error ? e.message : "desconocido"}`.slice(0, 500) }; }
      }
      await finish(exec.id, outcome.status, outcome.message, outcome.status === "FALLIDA" ? "ERROR" : "INFO");
      executed++;
    }
    return { executed };
  } catch (e) {
    console.error("[automations]", e);
    return { executed: 0 };
  }
}

async function finish(id: string, status: "EXITOSA" | "FALLIDA" | "OMITIDA", message: string, level: string) {
  await asSystem(async (tx) => {
    await tx.automationExecution.update({ where: { id }, data: { status, finishedAt: new Date() } });
    await tx.executionLog.create({ data: { executionId: id, level, message } });
  });
}

const dateLabel = (d: Date) => new Intl.DateTimeFormat("es-MX", { timeZone: "America/Monterrey", dateStyle: "medium", timeStyle: "short" }).format(d);

/**
 * Revisión programada (cada 15 min y a demanda): detecta tareas atrasadas y publicaciones a menos de 24 h.
 * Solo consulta si hay reglas activas para ese evento. Cada tarea/entrada dispara su evento una sola vez.
 */
export async function runScheduledChecks(now = new Date()): Promise<{ overdue: number; dueSoon: number; executed: number }> {
  const out = { overdue: 0, dueSoon: 0, executed: 0 };
  if (await isAutomationsPaused()) return out;
  const active = new Set((await asSystem((tx) => tx.automationRule.findMany({ where: { isActive: true, event: { in: ["task.overdue", "calendar.due_soon"] } }, select: { event: true } }))).map((r) => r.event));

  if (active.has("task.overdue")) {
    const tasks = await asSystem((tx) => tx.task.findMany({
      where: { status: { in: ["PENDIENTE", "EN_PROCESO", "EN_REVISION", "CORRECCIONES", "APROBADA"] }, dueDate: { lt: now } },
      include: { client: { select: { tradeName: true } } }, orderBy: { dueDate: "asc" }, take: 200,
    }));
    for (const t of tasks) {
      out.overdue++;
      out.executed += (await emitEvent({ type: "task.overdue", clientId: t.clientId, eventId: `task.overdue:${t.id}`, data: { cliente: t.client.tradeName, titulo: t.title, fecha: t.dueDate ? dateLabel(t.dueDate) : "", assigneeId: t.assigneeId, requesterId: t.createdById, href: `/tareas/${t.id}` } })).executed;
    }
  }
  if (active.has("calendar.due_soon")) {
    const entries = await asSystem((tx) => tx.contentCalendar.findMany({
      where: { status: "PROGRAMADO", scheduledAt: { gte: now, lte: new Date(now.getTime() + 24 * 3600_000) } },
      include: { client: { select: { tradeName: true } }, contentItem: { select: { title: true, kind: true } } }, take: 200,
    }));
    for (const e of entries) {
      out.dueSoon++;
      out.executed += (await emitEvent({ type: "calendar.due_soon", clientId: e.clientId, eventId: `calendar.due_soon:${e.id}`, data: { cliente: e.client.tradeName, titulo: e.title ?? e.contentItem?.title ?? "Publicación", tipo: e.contentItem?.kind, plataforma: e.platform, fecha: dateLabel(e.scheduledAt), href: "/calendario" } })).executed;
    }
  }
  return out;
}

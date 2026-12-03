import type { Prisma, TaskStatus } from "@prisma/client";
import { withTenant } from "../../db/tenant";
import { assertCan, type Actor } from "../../auth/actor";

export type DashboardFilters = {
  clientId?: string; status?: string; departmentId?: string; assigneeId?: string; from?: Date; to?: Date; serviceKey?: string;
};

const OPEN: TaskStatus[] = ["PENDIENTE", "EN_PROCESO", "EN_REVISION", "CORRECCIONES", "APROBADA"];

/**
 * Tarjetas por cliente. Solo se calculan métricas que existen hoy en BD;
 * las de módulos futuros (campañas, reportes) se devuelven como null (no se inventan).
 */
export async function dashboardCards(actor: Actor, f: DashboardFilters = {}) {
  assertCan(actor, "dashboard:read");
  return withTenant(actor.tenant, async (tx) => {
    const taskScope: Prisma.TaskWhereInput = {
      ...(f.departmentId ? { departmentId: f.departmentId } : {}),
      ...(f.assigneeId ? { assigneeId: f.assigneeId } : {}),
      ...(f.from || f.to ? { dueDate: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    };
    const clients = await tx.client.findMany({
      where: {
        ...(f.clientId ? { id: f.clientId } : {}),
        ...(f.status ? { status: f.status as never } : {}),
        ...(f.serviceKey ? { clientServices: { some: { serviceKey: f.serviceKey } } } : {}),
      },
      include: { brands: { select: { id: true, name: true } } },
      orderBy: [{ groupName: "asc" }, { tradeName: "asc" }],
    });
    const ids = clients.map((c) => c.id);
    const now = new Date();
    const in14 = new Date(now.getTime() + 14 * 86400000);
    const [projects, openTasks, overdue, upcoming, pending, services, inProd, scheduled, pendApprovals] = await Promise.all([
      tx.project.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: "ACTIVO" }, _count: true }),
      tx.task.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: { in: OPEN }, ...taskScope }, _count: true }),
      tx.task.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: { in: OPEN }, dueDate: { lt: now }, ...(f.departmentId ? { departmentId: f.departmentId } : {}), ...(f.assigneeId ? { assigneeId: f.assigneeId } : {}) }, _count: true }),
      tx.task.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: { in: OPEN }, dueDate: { gte: now, lte: in14 } }, _count: true }),
      tx.kbEntry.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: "PENDIENTE_APROBACION" }, _count: true }),
      tx.clientService.groupBy({ by: ["clientId"], where: { clientId: { in: ids } }, _count: true }),
      tx.contentItem.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: { not: "APROBADO" } }, _count: true }),
      tx.contentCalendar.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: "PROGRAMADO", scheduledAt: { gte: now } }, _count: true }),
      tx.approval.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: "PENDIENTE" }, _count: true }),
    ]);
    const m = <T extends { clientId: string; _count: number }>(rows: T[]) => new Map(rows.map((r) => [r.clientId, r._count]));
    const [mp, mo, mv, mu, mpend, ms, mi, msc, mpa] = [m(projects), m(openTasks), m(overdue), m(upcoming), m(pending), m(services), m(inProd), m(scheduled), m(pendApprovals)];
    return clients.map((c) => ({
      client: c,
      activeProjects: mp.get(c.id) ?? 0,
      openTasks: mo.get(c.id) ?? 0,
      overdueTasks: mv.get(c.id) ?? 0,
      upcomingDeliveries: mu.get(c.id) ?? 0,
      pendingValidations: mpend.get(c.id) ?? 0,
      contractedServices: ms.get(c.id) ?? 0, // 0 = aún sin definir
      contentInProduction: mi.get(c.id) ?? 0, // contenidos en borrador o en revisión
      scheduledPosts: msc.get(c.id) ?? 0, // entradas PROGRAMADAS a futuro (aún sin publicación automática)
      pendingApprovals: mpa.get(c.id) ?? 0,
      activeCampaigns: null as number | null,
      lastReport: null as string | null,
    }));
  });
}

export async function taskStatusBreakdown(actor: Actor) {
  assertCan(actor, "dashboard:read");
  return withTenant(actor.tenant, async (tx) => {
    const rows = await tx.task.groupBy({ by: ["status"], _count: true });
    return rows.map((r) => ({ status: r.status, count: r._count }));
  });
}

/** Búsqueda global (clientes, proyectos, tareas) limitada por permisos y RLS. */
export async function globalSearch(actor: Actor, q: string) {
  const term = q.trim();
  if (term.length < 2) return { clients: [], projects: [], tasks: [] };
  return withTenant(actor.tenant, async (tx) => {
    const contains = { contains: term, mode: "insensitive" as const };
    const [clients, projects, tasks] = await Promise.all([
      actor.permissions.has("clients:read") ? tx.client.findMany({ where: { OR: [{ tradeName: contains }, { legalName: contains }] }, select: { slug: true, tradeName: true }, take: 6 }) : [],
      actor.permissions.has("projects:read") ? tx.project.findMany({ where: { name: contains }, select: { id: true, name: true, client: { select: { slug: true, tradeName: true } } }, take: 6 }) : [],
      actor.permissions.has("tasks:read") ? tx.task.findMany({ where: { title: contains }, select: { id: true, number: true, title: true, client: { select: { tradeName: true } } }, take: 6 }) : [],
    ]);
    return { clients, projects, tasks };
  });
}

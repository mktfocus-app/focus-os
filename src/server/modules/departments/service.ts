import type { TaskStatus } from "@prisma/client";
import { prisma } from "../../db/client";
import { withTenant } from "../../db/tenant";
import { assertCan, type Actor } from "../../auth/actor";
import { AGENTS, isAgentKey } from "../../ai/agents";

const OPEN: TaskStatus[] = ["PENDIENTE", "EN_PROCESO", "EN_REVISION", "CORRECCIONES", "APROBADA"];
/** Qué rol humano pertenece a cada departamento (Investigación lo cubre solo el Agente 0). */
const ROLE_DEPT: Record<string, string> = { CREATIVO: "CREATIVO", PRODUCCION: "PRODUCCION", COMMUNITY: "COMMUNITY", ADMINISTRATIVO: "ADMINISTRACION" };

/**
 * Tablero por departamento: agentes y especialidades, equipo humano, carga de tareas y actividad reciente de los agentes.
 * Todo respeta permisos y aislamiento por cliente: las tareas y ejecuciones son solo las de los clientes del usuario.
 */
export async function departmentOverview(actor: Actor) {
  assertCan(actor, "dashboard:read");
  const now = new Date();
  const [depts, agents, users] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.agent.findMany({ include: { skills: { orderBy: { name: "asc" } } } }),
    actor.permissions.has("users:read") ? prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true, role: { select: { key: true, name: true } } }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);
  const scoped = await withTenant(actor.tenant, async (tx) => {
    const [open, overdue, done, runs] = await Promise.all([
      tx.task.groupBy({ by: ["departmentId"], where: { status: { in: OPEN } }, _count: true }),
      tx.task.groupBy({ by: ["departmentId"], where: { status: { in: OPEN }, dueDate: { lt: now } }, _count: true }),
      tx.task.groupBy({ by: ["departmentId"], where: { status: "COMPLETADA" }, _count: true }),
      actor.permissions.has("agents:run")
        ? tx.agentRun.findMany({ select: { id: true, agentKey: true, status: true, instruction: true, createdAt: true, client: { select: { tradeName: true } } }, orderBy: { createdAt: "desc" }, take: 150 })
        : Promise.resolve([]),
    ]);
    return { open, overdue, done, runs };
  });
  const cnt = (rows: { departmentId: string | null; _count: number }[]) => new Map(rows.map((r) => [r.departmentId, r._count]));
  const [mo, mv, md] = [cnt(scoped.open), cnt(scoped.overdue), cnt(scoped.done)];
  return depts.map((d) => {
    const deptAgents = agents.filter((a) => a.departmentId === d.id);
    const keys = new Set(deptAgents.map((a) => a.key));
    return {
      id: d.id, key: d.key, name: d.name,
      agents: deptAgents.map((a) => ({
        key: a.key, name: a.name, isPaused: a.isPaused,
        // Las especialidades vienen de la definición en código (fuente única) para no mostrar textos desactualizados.
        skills: isAgentKey(a.key) ? AGENTS[a.key].skills.map((s) => ({ key: s.key, name: s.name })) : a.skills.map((s) => ({ key: s.key, name: s.name })),
      })),
      team: users.filter((u) => ROLE_DEPT[u.role.key] === d.key).map((u) => ({ id: u.id, name: u.name, role: u.role.name })),
      tasks: { open: mo.get(d.id) ?? 0, overdue: mv.get(d.id) ?? 0, done: md.get(d.id) ?? 0 },
      recentRuns: scoped.runs.filter((r) => r.agentKey && keys.has(r.agentKey)).slice(0, 4),
    };
  });
}

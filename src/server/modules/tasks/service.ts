import { z } from "zod";
import type { Prisma, TaskStatus } from "@prisma/client";
import { withTenant, type Tx } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { canTransition, createsCycle } from "./domain";

const optDate = z.union([z.literal(""), z.coerce.date()]).transform((v) => (v === "" ? null : v)).nullable().optional();
const optId = z.union([z.literal(""), z.uuid()]).transform((v) => v || null).nullable().optional();

export const taskInput = z.object({
  clientId: z.uuid("Selecciona un cliente"),
  projectId: optId,
  brandId: optId,
  departmentId: optId,
  assigneeId: optId,
  title: z.string().trim().min(3, "El título es obligatorio").max(200),
  description: z.string().trim().max(4000).transform((v) => v || null).nullable().optional(),
  priority: z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]).default("MEDIA"),
  startDate: optDate,
  dueDate: optDate,
}).refine((v) => !v.startDate || !v.dueDate || v.dueDate >= v.startDate, {
  message: "La fecha límite no puede ser anterior a la fecha de inicio", path: ["dueDate"],
});

export type TaskFilters = {
  clientId?: string; departmentId?: string; assigneeId?: string; status?: TaskStatus; projectId?: string;
  from?: Date; to?: Date; q?: string;
};

const include = {
  client: { select: { tradeName: true, slug: true } },
  project: { select: { name: true } },
  department: { select: { name: true, key: true } },
  assignee: { select: { name: true } },
  blockedBy: { select: { dependsOnId: true } },
} satisfies Prisma.TaskInclude;

export async function listTasks(actor: Actor, f: TaskFilters = {}) {
  assertCan(actor, "tasks:read");
  return withTenant(actor.tenant, (tx) =>
    tx.task.findMany({
      where: {
        ...(f.clientId ? { clientId: f.clientId } : {}),
        ...(f.departmentId ? { departmentId: f.departmentId } : {}),
        ...(f.assigneeId ? { assigneeId: f.assigneeId } : {}),
        ...(f.projectId ? { projectId: f.projectId } : {}),
        ...(f.status ? { status: f.status } : {}),
        ...(f.from || f.to ? { dueDate: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
        ...(f.q ? { title: { contains: f.q, mode: "insensitive" } } : {}),
      },
      include,
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      take: 500,
    }),
  );
}

export async function getTask(actor: Actor, id: string) {
  assertCan(actor, "tasks:read");
  const task = await withTenant(actor.tenant, (tx) =>
    tx.task.findUnique({
      where: { id },
      include: { ...include, events: { orderBy: { createdAt: "desc" } }, blockedBy: { include: { dependsOn: { select: { id: true, number: true, title: true, status: true } } } } },
    }),
  );
  if (!task) throw new NotFoundError("Tarea no encontrada.");
  return task;
}

async function validateRefs(tx: Tx, i: z.infer<typeof taskInput>) {
  if (!(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
  if (i.projectId && !(await tx.project.findFirst({ where: { id: i.projectId, clientId: i.clientId } }))) throw new DomainError("El proyecto no pertenece al cliente.");
  if (i.brandId && !(await tx.brand.findFirst({ where: { id: i.brandId, clientId: i.clientId } }))) throw new DomainError("La unidad de marca no pertenece al cliente.");
  if (i.assigneeId) {
    const u = await tx.user.findUnique({ where: { id: i.assigneeId }, include: { clientAccess: true, role: true } });
    if (!u || !u.isActive) throw new DomainError("Responsable inválido.");
    if (!u.role.allClients && !u.clientAccess.some((a) => a.clientId === i.clientId)) {
      throw new DomainError("El responsable no tiene acceso a este cliente.");
    }
  }
}

export async function createTask(actor: Actor, raw: unknown) {
  assertCan(actor, "tasks:write");
  const i = taskInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    await validateRefs(tx, i);
    const task = await tx.task.create({
      data: {
        clientId: i.clientId, projectId: i.projectId ?? null, brandId: i.brandId ?? null, departmentId: i.departmentId ?? null,
        assigneeId: i.assigneeId ?? null, createdById: actor.userId, title: i.title, description: i.description ?? null,
        priority: i.priority, startDate: i.startDate ?? null, dueDate: i.dueDate ?? null,
      },
    });
    await tx.taskEvent.create({ data: { taskId: task.id, clientId: task.clientId, actorId: actor.userId, type: "CREATED", toValue: task.status } });
    await recordActivity(tx, { actorId: actor.userId, clientId: task.clientId, action: "task.created", entityType: "task", entityId: task.id, ip: actor.ip });
    return task;
  });
}

export async function updateTask(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "tasks:write");
  const i = taskInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const before = await tx.task.findUnique({ where: { id } });
    if (!before) throw new NotFoundError("Tarea no encontrada.");
    if (before.clientId !== i.clientId) throw new DomainError("No se puede mover una tarea a otro cliente.");
    await validateRefs(tx, i);
    const task = await tx.task.update({
      where: { id },
      data: {
        projectId: i.projectId ?? null, brandId: i.brandId ?? null, departmentId: i.departmentId ?? null, assigneeId: i.assigneeId ?? null,
        title: i.title, description: i.description ?? null, priority: i.priority, startDate: i.startDate ?? null, dueDate: i.dueDate ?? null,
      },
    });
    if (before.assigneeId !== task.assigneeId) {
      await tx.taskEvent.create({ data: { taskId: id, clientId: task.clientId, actorId: actor.userId, type: "ASSIGNED", fromValue: before.assigneeId, toValue: task.assigneeId } });
    }
    await tx.taskEvent.create({ data: { taskId: id, clientId: task.clientId, actorId: actor.userId, type: "UPDATED" } });
    await recordActivity(tx, { actorId: actor.userId, clientId: task.clientId, action: "task.updated", entityType: "task", entityId: id, ip: actor.ip });
    return task;
  });
}

/**
 * Cambia el estado con control de concurrencia: la actualización solo aplica si el estado actual
 * sigue siendo `from` (evita dobles clics y condiciones de carrera).
 */
export async function changeTaskStatus(actor: Actor, id: string, from: TaskStatus, to: TaskStatus, note?: string) {
  assertCan(actor, "tasks:write");
  return withTenant(actor.tenant, async (tx) => {
    const task = await tx.task.findUnique({ where: { id }, include: { blockedBy: { include: { dependsOn: { select: { status: true, number: true } } } } } });
    if (!task) throw new NotFoundError("Tarea no encontrada.");
    if (task.status !== from) throw new DomainError("La tarea cambió de estado mientras la veías. Recarga e inténtalo de nuevo.");
    if (!canTransition(from, to)) throw new DomainError(`No se puede pasar de "${from}" a "${to}".`);
    if (to === "COMPLETADA" || to === "EN_REVISION") {
      const open = task.blockedBy.filter((d) => d.dependsOn.status !== "COMPLETADA");
      if (open.length) throw new DomainError(`Bloqueada por tareas sin completar: ${open.map((d) => `T-${String(d.dependsOn.number).padStart(4, "0")}`).join(", ")}.`);
    }
    const res = await tx.task.updateMany({
      where: { id, status: from },
      data: { status: to, completedAt: to === "COMPLETADA" ? new Date() : null },
    });
    if (res.count !== 1) throw new DomainError("La tarea cambió de estado mientras la veías. Recarga e inténtalo de nuevo.");
    await tx.taskEvent.create({ data: { taskId: id, clientId: task.clientId, actorId: actor.userId, type: "STATUS_CHANGED", fromValue: from, toValue: to, note: note ?? null } });
    await recordActivity(tx, { actorId: actor.userId, clientId: task.clientId, action: "task.status_changed", entityType: "task", entityId: id, metadata: { from, to }, ip: actor.ip });
  });
}

export async function addDependency(actor: Actor, taskId: string, dependsOnId: string) {
  assertCan(actor, "tasks:write");
  return withTenant(actor.tenant, async (tx) => {
    const [a, b] = await Promise.all([tx.task.findUnique({ where: { id: taskId } }), tx.task.findUnique({ where: { id: dependsOnId } })]);
    if (!a || !b) throw new NotFoundError("Tarea no encontrada.");
    if (a.clientId !== b.clientId) throw new DomainError("Las dependencias solo pueden existir entre tareas del mismo cliente.");
    const edges = (await tx.taskDependency.findMany({ where: { clientId: a.clientId } })).map((e) => [e.taskId, e.dependsOnId] as [string, string]);
    if (createsCycle(edges, taskId, dependsOnId)) throw new DomainError("Esa dependencia crearía un ciclo.");
    await tx.taskDependency.upsert({
      where: { taskId_dependsOnId: { taskId, dependsOnId } }, update: {}, create: { taskId, dependsOnId, clientId: a.clientId },
    });
    await tx.taskEvent.create({ data: { taskId, clientId: a.clientId, actorId: actor.userId, type: "UPDATED", note: `Depende de T-${String(b.number).padStart(4, "0")}` } });
  });
}

export async function removeDependency(actor: Actor, taskId: string, dependsOnId: string) {
  assertCan(actor, "tasks:write");
  await withTenant(actor.tenant, (tx) => tx.taskDependency.deleteMany({ where: { taskId, dependsOnId } }));
}

export async function addTaskComment(actor: Actor, taskId: string, note: string) {
  assertCan(actor, "tasks:write");
  const text = note.trim();
  if (text.length < 1 || text.length > 2000) throw new DomainError("El comentario debe tener entre 1 y 2000 caracteres.");
  return withTenant(actor.tenant, async (tx) => {
    const t = await tx.task.findUnique({ where: { id: taskId } });
    if (!t) throw new NotFoundError("Tarea no encontrada.");
    await tx.taskEvent.create({ data: { taskId, clientId: t.clientId, actorId: actor.userId, type: "COMMENT", note: text } });
  });
}

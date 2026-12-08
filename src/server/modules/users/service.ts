import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../db/client";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { hashPassword, MIN_PASSWORD_LENGTH } from "../../auth/password";
import { revokeAllUserSessions } from "../../auth/session";
import { recordActivity } from "../audit/service";
import { withTenant } from "../../db/tenant";

export const userInput = z.object({
  name: z.string().trim().min(2, "El nombre es obligatorio").max(120),
  email: z.email("Correo inválido").transform((v) => v.toLowerCase()),
  roleId: z.uuid("Selecciona un rol"),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Mínimo ${MIN_PASSWORD_LENGTH} caracteres`).max(200),
  clientIds: z.array(z.uuid()).default([]),
});

export async function listUsers(actor: Actor) {
  assertCan(actor, "users:read");
  return prisma.user.findMany({
    select: { id: true, name: true, email: true, isActive: true, lastLoginAt: true, totpEnabledAt: true, role: { select: { id: true, key: true, name: true, allClients: true } }, clientAccess: { select: { clientId: true } } },
    orderBy: { name: "asc" },
  });
}

export async function listRoles(actor: Actor) {
  assertCan(actor, "users:read");
  return prisma.role.findMany({ include: { permissions: { include: { permission: true } } }, orderBy: { name: "asc" } });
}

/** Usuarios que pueden ser responsables de tareas de un cliente (activos con acceso). */
export async function listAssignable(actor: Actor, clientId?: string) {
  assertCan(actor, "tasks:read");
  return prisma.user.findMany({
    where: {
      isActive: true, role: { permissions: { some: { permission: { key: "app:access" } } } },
      ...(clientId ? { OR: [{ role: { allClients: true } }, { clientAccess: { some: { clientId } } }] } : {}),
    },
    select: { id: true, name: true }, orderBy: { name: "asc" },
  });
}

async function setAccess(userId: string, clientIds: string[], actor: Actor) {
  // Los clientes se validan con el contexto del actor: no se puede otorgar acceso a clientes que el actor no ve.
  await withTenant(actor.tenant, async (tx) => {
    const valid = await tx.client.findMany({ where: { id: { in: clientIds } }, select: { id: true } });
    await tx.userClientAccess.deleteMany({ where: { userId } });
    await tx.userClientAccess.createMany({ data: valid.map((c) => ({ userId, clientId: c.id })) });
  });
}

export async function createUser(actor: Actor, raw: unknown) {
  assertCan(actor, "users:write");
  const i = userInput.parse(raw);
  try {
    const user = await prisma.user.create({ data: { name: i.name, email: i.email, roleId: i.roleId, passwordHash: await hashPassword(i.password) } });
    await setAccess(user.id, i.clientIds, actor);
    await recordActivity(null, { actorId: actor.userId, action: "user.created", entityType: "user", entityId: user.id, ip: actor.ip });
    return user;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new DomainError("Ya existe un usuario con ese correo.");
    throw e;
  }
}

export const userUpdate = z.object({
  roleId: z.uuid(), isActive: z.coerce.boolean(), clientIds: z.array(z.uuid()).default([]),
});

export async function updateUser(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "users:write");
  const i = userUpdate.parse(raw);
  const before = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!before) throw new NotFoundError("Usuario no encontrado.");
  if (id === actor.userId && !i.isActive) throw new DomainError("No puedes desactivar tu propia cuenta.");
  if (before.role.key === "ADMIN" && (!i.isActive || i.roleId !== before.roleId)) {
    const admins = await prisma.user.count({ where: { isActive: true, role: { key: "ADMIN" } } });
    if (admins <= 1) throw new DomainError("Debe existir al menos un administrador activo.");
  }
  await prisma.user.update({ where: { id }, data: { roleId: i.roleId, isActive: i.isActive } });
  await setAccess(id, i.clientIds, actor);
  // Cambios de rol/acceso/estado invalidan sesiones abiertas.
  await revokeAllUserSessions(id);
  await recordActivity(null, { actorId: actor.userId, action: "user.updated", entityType: "user", entityId: id, ip: actor.ip });
}

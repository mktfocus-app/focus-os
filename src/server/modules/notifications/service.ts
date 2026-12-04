import { prisma } from "../../db/client";
import type { Actor } from "../../auth/actor";

/** Las notificaciones son personales: cada usuario solo lee y marca las suyas (no hace falta permiso extra). */
export async function listMyNotifications(actor: Actor, f: { unreadOnly?: boolean } = {}) {
  return prisma.notification.findMany({
    where: { userId: actor.userId, ...(f.unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: "desc" }, take: 100,
  });
}
export async function unreadCount(actor: Actor) {
  return prisma.notification.count({ where: { userId: actor.userId, readAt: null } });
}
export async function markNotificationRead(actor: Actor, id: string) {
  await prisma.notification.updateMany({ where: { id, userId: actor.userId, readAt: null }, data: { readAt: new Date() } });
}
export async function markAllNotificationsRead(actor: Actor) {
  await prisma.notification.updateMany({ where: { userId: actor.userId, readAt: null }, data: { readAt: new Date() } });
}

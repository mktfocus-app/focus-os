import { withTenant } from "../../db/tenant";
import type { Actor } from "@/server/auth/actor";
import { pendingApprovalsCount } from "../approvals/service";
import { unreadCount } from "../notifications/service";

/** Lo que toca atender ahora: solo cuenta lo que el usuario tiene permiso de ver. */
export async function todayPanel(actor: Actor) {
  const can = (p: string) => actor.permissions.has(p as never);
  const now = new Date(), week = new Date(now.getTime() + 7 * 864e5);
  const [approvals, unread, posts] = await Promise.all([
    can("approvals:read") ? pendingApprovalsCount(actor) : Promise.resolve(null),
    unreadCount(actor),
    can("calendar:read")
      ? withTenant(actor.tenant, (tx) => tx.contentCalendar.findMany({
          where: { scheduledAt: { gte: now, lt: week }, status: { in: ["PLANEADO", "PROGRAMADO"] } },
          select: { id: true, scheduledAt: true, platform: true, status: true, title: true, client: { select: { tradeName: true } }, contentItem: { select: { title: true } } },
          orderBy: { scheduledAt: "asc" }, take: 6,
        }))
      : Promise.resolve(null),
  ]);
  return { approvals, unread, posts };
}

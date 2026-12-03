import { prisma } from "@/server/db/client";
import { withTenant } from "@/server/db/tenant";
import type { Actor } from "@/server/auth/actor";
import { PERMISSIONS, ROLES } from "@/server/auth/permissions";

export function actorFor(roleKey: keyof typeof ROLES, clientIds: string[] = [], userId = "00000000-0000-0000-0000-000000000000"): Actor {
  const role = ROLES[roleKey]!;
  return {
    userId, name: "Test", email: "t@t.test", roleKey, permissions: new Set<string>(role.permissions),
    tenant: { unrestricted: role.allClients, clientIds },
  };
}
export const ALL = new Set(Object.keys(PERMISSIONS));

export async function adminUserId() {
  const u = await prisma.user.findFirstOrThrow({ where: { role: { key: "ADMIN" } } });
  return u.id;
}
export async function clientId(slug: string) {
  const admin = actorFor("ADMIN");
  return withTenant(admin.tenant, async (tx) => (await tx.client.findUniqueOrThrow({ where: { slug } })).id);
}

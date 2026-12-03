import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveSession, SESSION_COOKIE, hashToken } from "./session";
import type { Actor } from "./actor";

/** Resuelve el actor de la petición actual (memoizado por petición). */
export const getActor = cache(async (): Promise<Actor | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await resolveSession(token);
  if (!session) return null;
  const { user } = session;
  const h = await headers();
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    roleKey: user.role.key,
    permissions: new Set(user.role.permissions.map((rp) => rp.permission.key)),
    tenant: { unrestricted: user.role.allClients, clientIds: user.clientAccess.map((a) => a.clientId) },
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  };
});

export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  if (!actor.permissions.has("app:access")) redirect("/login?error=portal");
  return actor;
}

export async function currentTokenHash(): Promise<string | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : undefined;
}

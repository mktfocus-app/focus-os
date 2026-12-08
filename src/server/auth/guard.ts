import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveSession, SESSION_COOKIE, hashToken } from "./session";
import type { Actor } from "./actor";
import { clientIp } from "./ip";
import { isTwoFactorRequired, needsTwoFactorSetup } from "./two-factor";

/** Actor de la petición actual, aunque deba configurar la verificación en dos pasos (memoizado por petición). */
export const getActorRaw = cache(async (): Promise<Actor | null> => {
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
    ip: clientIp((n) => h.get(n)),
    needs2faSetup: needsTwoFactorSetup(!!user.totpEnabledAt, await isTwoFactorRequired()),
  };
});

/** Para rutas de API: un usuario que aún debe configurar su verificación en dos pasos no tiene acceso (responden 401). */
export const getActor = cache(async (): Promise<Actor | null> => {
  const a = await getActorRaw();
  return a && !a.needs2faSetup ? a : null;
});

/** Para páginas. Con `allowSetup` deja pasar a quien debe configurar la verificación (solo Configuración); a los demás los lleva ahí. */
export async function requireActor(opts: { allowSetup?: boolean } = {}): Promise<Actor> {
  const actor = await getActorRaw();
  if (!actor) redirect("/login");
  if (!actor.permissions.has("app:access")) redirect("/login?error=portal");
  if (actor.needs2faSetup && !opts.allowSetup) redirect("/configuracion?seguridad=requerida");
  return actor;
}

export async function currentTokenHash(): Promise<string | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : undefined;
}

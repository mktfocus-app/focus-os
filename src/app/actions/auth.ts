"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { login, completeTwoFactorLogin, changePassword } from "@/server/auth/auth-service";
import { PENDING_COOKIE, PENDING_TTL_MS } from "@/server/auth/pending";
import { clientIp } from "@/server/auth/ip";
import { SESSION_COOKIE, revokeSession } from "@/server/auth/session";
import { currentTokenHash, requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";

const loginSchema = z.object({ email: z.email("Correo inválido"), password: z.string().min(1, "Ingresa tu contraseña") });

const cookieBase = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" };

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let needsCode = false;
  const res = await safe(async () => {
    const i = loginSchema.parse(formObject(fd));
    const h = await headers();
    const r = await login(i.email, i.password, { ip: clientIp((n) => h.get(n)), userAgent: h.get("user-agent") });
    const jar = await cookies();
    if (r.kind === "2fa") { jar.set(PENDING_COOKIE, r.pending, { ...cookieBase, maxAge: PENDING_TTL_MS / 1000 }); needsCode = true; return; }
    jar.set(SESSION_COOKIE, r.token, { ...cookieBase, expires: r.expiresAt });
  });
  if (res?.ok) redirect(needsCode ? "/login/verificar" : "/dashboard");
  return res;
}

/** Segundo paso del inicio de sesión: código del autenticador o código de respaldo. */
export async function verifyTwoFactorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await safe(async () => {
    const code = z.string().trim().min(6, "Escribe el código").max(20).parse(String(fd.get("code") ?? ""));
    const jar = await cookies();
    const h = await headers();
    const { token, expiresAt } = await completeTwoFactorLogin(jar.get(PENDING_COOKIE)?.value, code, { ip: clientIp((n) => h.get(n)), userAgent: h.get("user-agent") });
    jar.set(SESSION_COOKIE, token, { ...cookieBase, expires: expiresAt });
    jar.delete(PENDING_COOKIE);
  });
  if (res?.ok) redirect("/dashboard");
  return res;
}

export async function cancelTwoFactorAction() {
  (await cookies()).delete(PENDING_COOKIE);
  redirect("/login");
}

export async function logoutAction() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await revokeSession(token);
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const actor = await requireActor({ allowSetup: true });
    const i = z.object({ current: z.string().min(1), next: z.string() }).parse(formObject(fd));
    await changePassword(actor.userId, i.current, i.next, await currentTokenHash());
    return "Contraseña actualizada. Se cerraron tus otras sesiones.";
  });
}

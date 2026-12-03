"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { login, changePassword } from "@/server/auth/auth-service";
import { SESSION_COOKIE, revokeSession } from "@/server/auth/session";
import { currentTokenHash, requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";

const loginSchema = z.object({ email: z.email("Correo inválido"), password: z.string().min(1, "Ingresa tu contraseña") });

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await safe(async () => {
    const i = loginSchema.parse(formObject(fd));
    const h = await headers();
    const { token, expiresAt } = await login(i.email, i.password, {
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, userAgent: h.get("user-agent"),
    });
    (await cookies()).set(SESSION_COOKIE, token, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt,
    });
  });
  if (res?.ok) redirect("/dashboard");
  return res;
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
    const actor = await requireActor();
    const i = z.object({ current: z.string().min(1), next: z.string() }).parse(formObject(fd));
    await changePassword(actor.userId, i.current, i.next, await currentTokenHash());
    return "Contraseña actualizada. Se cerraron tus otras sesiones.";
  });
}

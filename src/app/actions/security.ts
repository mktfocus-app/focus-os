"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActor } from "@/server/auth/guard";
import { SESSION_COOKIE, revokeAllUserSessions } from "@/server/auth/session";
import { adminResetTwoFactor, beginTwoFactorSetup, confirmTwoFactorSetup, disableTwoFactor, regenerateRecoveryCodes, setTwoFactorRequired } from "@/server/auth/two-factor";
import { safe, safeData, type ActionState, type DataState } from "@/server/action";

// Estas acciones usan allowSetup: quien debe configurar su verificación necesita poder hacerlo.
const me = () => requireActor({ allowSetup: true });
const refresh = () => { revalidatePath("/configuracion"); revalidatePath("/usuarios"); };

export async function beginTwoFactorAction(_: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await beginTwoFactorSetup((await me()).userId); refresh(); });
}
export async function confirmTwoFactorAction(_: DataState<string[]>, fd: FormData): Promise<DataState<string[]>> {
  // Sin revalidar aquí: si la página se actualizara ahora, la pantalla de activación se cerraría y los códigos de respaldo
  // (que se muestran una sola vez) desaparecerían antes de que se vean. La pantalla se actualiza al pulsar «Ya los guardé».
  return safeData(async () => confirmTwoFactorSetup((await me()).userId, String(fd.get("code") ?? "")));
}
export async function disableTwoFactorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const i = z.object({ password: z.string().min(1, "Escribe tu contraseña"), code: z.string().min(6, "Escribe un código") }).parse({ password: fd.get("password"), code: fd.get("code") });
    await disableTwoFactor((await me()).userId, i.password, i.code); refresh(); return "Verificación en dos pasos desactivada.";
  });
}
export async function regenerateCodesAction(_: DataState<string[]>, fd: FormData): Promise<DataState<string[]>> {
  return safeData(async () => { const codes = await regenerateRecoveryCodes((await me()).userId, String(fd.get("password") ?? "")); refresh(); return codes; });
}
export async function setRequireTwoFactorAction(required: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await setTwoFactorRequired(await me(), required); refresh(); return required ? "Ahora todo el equipo debe usar verificación en dos pasos." : "Ya no es obligatoria para el equipo."; });
}
export async function adminResetTwoFactorAction(userId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await adminResetTwoFactor(await me(), userId); refresh(); return "Verificación restablecida. Se cerraron sus sesiones."; });
}
/** Cierra la sesión en TODOS los dispositivos (incluido este). */
export async function logoutEverywhereAction() {
  const actor = await me();
  await revokeAllUserSessions(actor.userId);
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

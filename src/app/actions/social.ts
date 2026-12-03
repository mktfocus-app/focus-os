"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";
import { createSocialAccount, decideSocialAccount, deleteSocialAccount } from "@/server/modules/social/service";

const refresh = () => { revalidatePath("/integraciones"); revalidatePath("/dashboard"); };

export async function createSocialAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { const a = await createSocialAccount(await requireActor(), formObject(fd)); refresh(); return a.status === "CONFIRMADA" ? "Cuenta registrada." : "Cuenta enviada para confirmación."; });
}
export async function decideSocialAccountAction(id: string, decision: "CONFIRMADA" | "RECHAZADA", _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await decideSocialAccount(await requireActor(), id, decision); refresh(); return decision === "CONFIRMADA" ? "Cuenta confirmada." : "Cuenta rechazada."; });
}
export async function deleteSocialAccountAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await deleteSocialAccount(await requireActor(), id); refresh(); return "Cuenta eliminada."; });
}

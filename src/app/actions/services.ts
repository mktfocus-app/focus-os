"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";
import { deleteService, upsertService } from "@/server/modules/services/service";

const refresh = () => { for (const p of ["/servicios", "/dashboard", "/reportes"]) revalidatePath(p); };
export async function upsertServiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await upsertService(await requireActor(), formObject(fd)); refresh(); return "Servicio guardado."; });
}
export async function deleteServiceAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await deleteService(await requireActor(), id); refresh(); return "Servicio eliminado."; });
}

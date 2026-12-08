"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";
import { addLinkAsset, deleteAsset } from "@/server/modules/library/service";

export async function addLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await addLinkAsset(await requireActor(), formObject(fd)); revalidatePath("/biblioteca"); return "Enlace agregado."; });
}
export async function deleteAssetAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await deleteAsset(await requireActor(), id); revalidatePath("/biblioteca"); return "Archivo eliminado."; });
}

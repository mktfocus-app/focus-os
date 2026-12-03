"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";
import { decideApproval, requestContentApproval } from "@/server/modules/approvals/service";
import { updateContent, setContentStatus } from "@/server/modules/content/service";
import { createCalendarEntry, setCalendarStatus, type CalStatus } from "@/server/modules/calendar/service";

const refresh = () => { for (const p of ["/aprobaciones", "/contenidos", "/calendario"]) revalidatePath(p); };

export async function requestApprovalAction(contentId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { const ap = await requestContentApproval(await requireActor(), contentId); refresh(); return ap.status === "APROBADA" ? "Contenido de uso interno: aprobado automáticamente." : "Solicitud enviada a Aprobaciones."; });
}
export async function decideApprovalAction(id: string, decision: "APROBADA" | "RECHAZADA", _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await decideApproval(await requireActor(), id, { decision, note: String(fd.get("note") ?? "") }); refresh(); return decision === "APROBADA" ? "Contenido aprobado." : "Contenido rechazado."; });
}
export async function updateContentAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await updateContent(await requireActor(), id, { title: String(fd.get("title") ?? ""), body: String(fd.get("body") ?? "") }); refresh(); return "Contenido actualizado. Si estaba aprobado, requiere una nueva aprobación."; });
}
export async function revertContentAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await setContentStatus(await requireActor(), id, "BORRADOR"); refresh(); return "Contenido regresado a borrador."; });
}
export async function createCalendarEntryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const o = formObject(fd);
    // El navegador envía hora local sin zona: se interpreta como hora de Monterrey (UTC-6).
    const at = String(o.scheduledAt ?? "");
    const scheduledAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) ? `${at}:00-06:00` : at;
    await createCalendarEntry(await requireActor(), { ...o, scheduledAt });
    refresh(); return "Entrada agregada al calendario.";
  });
}
export async function setCalendarStatusAction(id: string, status: CalStatus, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await setCalendarStatus(await requireActor(), id, status); refresh(); return `Estado: ${status}.`; });
}

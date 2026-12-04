"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { safe, type ActionState } from "@/server/action";
import { createRule, createRuleFromTemplate, deleteRule, pauseAutomations, runChecksNow, setRuleActive } from "@/server/modules/automations/service";
import { markAllNotificationsRead, markNotificationRead } from "@/server/modules/notifications/service";

const refresh = () => { revalidatePath("/automatizaciones"); revalidatePath("/notificaciones"); };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const many = (fd: FormData, k: string) => fd.getAll(k).map(String).filter(Boolean);

export async function createRuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const type = str(fd, "actionType");
    const action = type === "create_task"
      ? { type, title: str(fd, "taskTitle"), description: str(fd, "taskDescription") || undefined, priority: str(fd, "priority") || "MEDIA",
          dueInDays: str(fd, "dueInDays") === "" ? undefined : Number(str(fd, "dueInDays")), departmentKey: str(fd, "departmentKey") || undefined, assignee: str(fd, "assignee") || "none" }
      : { type, target: str(fd, "target"), role: str(fd, "role") || undefined, title: str(fd, "notifyTitle"), body: str(fd, "notifyBody") || undefined, href: str(fd, "href") || undefined };
    await createRule(await requireActor(), {
      name: str(fd, "name"), event: str(fd, "event"), clientId: str(fd, "clientId") || null,
      condition: { kinds: many(fd, "kinds[]"), levels: many(fd, "levels[]"), platforms: many(fd, "platforms[]"), agents: many(fd, "agents[]") }, action,
    });
    refresh(); return "Automatización creada.";
  });
}
export async function createFromTemplateAction(key: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await createRuleFromTemplate(await requireActor(), key); refresh(); return "Automatización activada."; });
}
export async function toggleRuleAction(id: string, active: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await setRuleActive(await requireActor(), id, active); refresh(); return active ? "Automatización activada." : "Automatización pausada."; });
}
export async function deleteRuleAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await deleteRule(await requireActor(), id); refresh(); return "Automatización eliminada."; });
}
export async function pauseAllAction(paused: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await pauseAutomations(await requireActor(), paused); refresh(); return paused ? "Automatizaciones en pausa." : "Automatizaciones reanudadas."; });
}
export async function runChecksAction(_: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => {
    const r = await runChecksNow(await requireActor()); refresh();
    return `Revisión terminada: ${r.overdue} tarea(s) atrasada(s), ${r.dueSoon} publicación(es) próxima(s), ${r.executed} ejecución(es) nueva(s).`;
  });
}
export async function markAllReadAction(_: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await markAllNotificationsRead(await requireActor()); revalidatePath("/", "layout"); return "Avisos marcados como leídos."; });
}
export async function markReadAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await markNotificationRead(await requireActor(), id); revalidatePath("/", "layout"); });
}

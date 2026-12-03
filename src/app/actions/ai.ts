"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { assertCan, DomainError } from "@/server/auth/actor";
import { safe, type ActionState } from "@/server/action";
import { prisma } from "@/server/db/client";
import { runCommand } from "@/server/ai/orchestrator";
import { setAiPaused } from "@/server/ai/settings";
import { isAgentKey } from "@/server/ai/agents";
import { setContentStatus } from "@/server/modules/content/service";

export async function runCommandAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const actor = await requireActor();
    const r = await runCommand(actor, { instruction: String(fd.get("instruction") ?? ""), clientId: String(fd.get("clientId") ?? "") || null, agentKey: String(fd.get("agentKey") ?? "") || null });
    revalidatePath("/comando"); revalidatePath("/contenidos"); revalidatePath("/tareas"); revalidatePath("/integraciones"); revalidatePath("/clientes");
    if (r.status !== "COMPLETED") throw new DomainError(r.text);
    return "Instrucción ejecutada.";
  });
}
export async function setGlobalPauseAction(paused: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { const a = await requireActor(); assertCan(a, "agents:manage"); await setAiPaused(paused, a.userId); revalidatePath("/agentes"); return paused ? "IA en pausa." : "IA reanudada."; });
}
export async function setAgentPauseAction(key: string, paused: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => {
    const a = await requireActor(); assertCan(a, "agents:manage");
    if (!isAgentKey(key)) throw new Error("Agente inválido");
    await prisma.agent.update({ where: { key }, data: { isPaused: paused } });
    revalidatePath("/agentes"); return paused ? "Agente en pausa." : "Agente reanudado.";
  });
}
export async function setContentStatusAction(id: string, status: "BORRADOR" | "APROBADO", _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await setContentStatus(await requireActor(), id, status); revalidatePath("/contenidos"); return status === "APROBADO" ? "Contenido aprobado." : "Contenido regresado a borrador."; });
}

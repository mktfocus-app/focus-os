"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";
import { addBrand, createClient, updateClient } from "@/server/modules/clients/service";
import { approveKbEntry, attachEvidence, createKbEntry, editKbEntry, markOutdated, rejectKbEntry, requestEvidence } from "@/server/modules/kb/service";

export async function createClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const actor = await requireActor();
    await createClient(actor, formObject(fd));
    revalidatePath("/clientes"); revalidatePath("/dashboard");
    return "Cliente creado.";
  });
}
export async function updateClientAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const actor = await requireActor();
    await updateClient(actor, id, formObject(fd));
    revalidatePath("/clientes", "layout"); revalidatePath("/dashboard");
    return "Cliente actualizado.";
  });
}
export async function addBrandAction(clientId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const actor = await requireActor();
    await addBrand(actor, clientId, formObject(fd));
    revalidatePath("/clientes", "layout");
    return "Unidad de marca agregada.";
  });
}

async function run(fn: (actor: Awaited<ReturnType<typeof requireActor>>) => Promise<string>): Promise<ActionState> {
  return safe(async () => {
    const actor = await requireActor();
    const m = await fn(actor);
    revalidatePath("/clientes", "layout"); revalidatePath("/dashboard");
    return m;
  });
}

export async function createKbAction(clientId: string, _: ActionState, fd: FormData) { return run(async (a) => { await createKbEntry(a, clientId, formObject(fd)); return "Dato registrado."; }); }
export async function approveKbAction(id: string, _: ActionState, fd: FormData) { return run(async (a) => { await approveKbEntry(a, id, formObject(fd)); return "Dato aprobado."; }); }
export async function rejectKbAction(id: string, _: ActionState, fd: FormData) { return run(async (a) => { await rejectKbEntry(a, id, formObject(fd)); return "Dato rechazado."; }); }
export async function editKbAction(id: string, _: ActionState, fd: FormData) { return run(async (a) => { await editKbEntry(a, id, formObject(fd)); return "Dato editado; queda pendiente de nueva validación."; }); }
export async function requestEvidenceAction(id: string, _: ActionState, fd: FormData) { return run(async (a) => { await requestEvidence(a, id, formObject(fd)); return "Evidencia solicitada."; }); }
export async function attachEvidenceAction(id: string, _: ActionState, fd: FormData) { return run(async (a) => { await attachEvidence(a, id, formObject(fd)); return "Evidencia adjuntada."; }); }
export async function outdatedKbAction(id: string, _: ActionState, _fd: FormData) { return run(async (a) => { await markOutdated(a, id); return "Marcado como desactualizado."; }); }

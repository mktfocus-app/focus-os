"use server";
import { revalidatePath } from "next/cache";
import type { TaskStatus } from "@prisma/client";
import { requireActor } from "@/server/auth/guard";
import { safe, formObject, type ActionState } from "@/server/action";
import { createProject, updateProject } from "@/server/modules/projects/service";
import { addDependency, addTaskComment, changeTaskStatus, createTask, removeDependency, updateTask } from "@/server/modules/tasks/service";
import { createUser, updateUser } from "@/server/modules/users/service";

const refresh = () => { revalidatePath("/proyectos"); revalidatePath("/tareas"); revalidatePath("/dashboard"); revalidatePath("/clientes", "layout"); };

export async function createProjectAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await createProject(await requireActor(), formObject(fd)); refresh(); return "Proyecto creado."; });
}
export async function updateProjectAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await updateProject(await requireActor(), id, formObject(fd)); refresh(); return "Proyecto actualizado."; });
}
export async function createTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await createTask(await requireActor(), formObject(fd)); refresh(); return "Tarea creada."; });
}
export async function updateTaskAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await updateTask(await requireActor(), id, formObject(fd)); refresh(); return "Tarea actualizada."; });
}
export async function changeStatusAction(id: string, from: TaskStatus, to: TaskStatus, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await changeTaskStatus(await requireActor(), id, from, to); refresh(); });
}
export async function commentAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await addTaskComment(await requireActor(), id, String(fd.get("note") ?? "")); refresh(); return "Comentario agregado."; });
}
export async function addDependencyAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => { await addDependency(await requireActor(), id, String(fd.get("dependsOnId") ?? "")); refresh(); return "Dependencia agregada."; });
}
export async function removeDependencyAction(id: string, dependsOnId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return safe(async () => { await removeDependency(await requireActor(), id, dependsOnId); refresh(); });
}
export async function createUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const o = formObject(fd);
    await createUser(await requireActor(), { ...o, clientIds: fd.getAll("clientIds") });
    revalidatePath("/usuarios");
    return "Usuario creado.";
  });
}
export async function updateUserAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const o = formObject(fd);
    await updateUser(await requireActor(), id, { ...o, clientIds: fd.getAll("clientIds") });
    revalidatePath("/usuarios");
    return "Usuario actualizado; sus sesiones abiertas se cerraron.";
  });
}

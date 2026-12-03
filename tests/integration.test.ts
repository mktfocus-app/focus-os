import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { withTenant } from "@/server/db/tenant";
import { ForbiddenError } from "@/server/auth/actor";
import { listClients } from "@/server/modules/clients/service";
import { approveKbEntry, createKbEntry, editKbEntry, getUsableFacts, listKb, pendingValidation, rejectKbEntry } from "@/server/modules/kb/service";
import { changeTaskStatus, createTask, listTasks, addDependency } from "@/server/modules/tasks/service";
import { dashboardCards } from "@/server/modules/dashboard/service";
import { createProject, listProjects } from "@/server/modules/projects/service";
import { actorFor, adminUserId, clientId } from "./helpers";

afterAll(() => prisma.$disconnect());

describe("precarga", () => {
  it("existen los 8 expedientes, independientes", async () => {
    const admin = actorFor("ADMIN");
    const clients = await listClients(admin);
    expect(clients.map((c) => c.slug).sort()).toEqual([
      "balanc", "cintya-ovalle", "focus-entertainment", "perfilat-kids", "perfilat-mexico", "perfilat-monterrey", "power-flag-elite", "revolution-detailing-monterrey",
    ]);
    const pf = clients.find((c) => c.slug === "power-flag-elite")!;
    expect(pf.brands.map((b) => b.name).sort()).toEqual(["Power Flag Elite", "Super Star Elite"]);
  });
});

describe("aislamiento (RLS)", () => {
  it("sin contexto la base devuelve cero filas", async () => {
    expect(await prisma.client.count()).toBe(0);
    expect(await prisma.kbEntry.count()).toBe(0);
  });
  it("un usuario acotado solo ve su cliente y su KB", async () => {
    const mty = await clientId("perfilat-monterrey");
    const mx = await clientId("perfilat-mexico");
    const actor = actorFor("CREATIVO", [mty]);
    const clients = await listClients(actor);
    expect(clients.map((c) => c.slug)).toEqual(["perfilat-monterrey"]);
    const kbMx = await listKb(actor, mx);
    expect(kbMx).toHaveLength(0); // clientId ajeno: invisible
    const kbMty = await listKb(actor, mty);
    expect(kbMty.length).toBeGreaterThan(0);
    expect(kbMty.every((e) => e.clientId === mty)).toBe(true);
  });
  it("no puede escribir en otro cliente", async () => {
    const mty = await clientId("perfilat-monterrey");
    const mx = await clientId("perfilat-mexico");
    const actor = actorFor("CREATIVO", [mty], await adminUserId());
    await expect(createTask(actor, { clientId: mx, title: "Intruso" })).rejects.toThrow();
    await expect(
      withTenant(actor.tenant, (tx) => tx.kbEntry.create({ data: { clientId: mx, category: "OTRO", field: "x" } })),
    ).rejects.toThrow();
  });
  it("un rol sin permiso es rechazado antes de tocar la BD", async () => {
    const cliente = { ...actorFor("CLIENTE"), permissions: new Set<string>(["portal:access"]) };
    await expect(listClients(cliente)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("base de conocimiento: pendiente vs. afirmable", () => {
  it("los datos pendientes no son afirmables; al aprobar sí", async () => {
    const admin = actorFor("ADMIN", [], await adminUserId());
    const kids = await clientId("perfilat-kids");
    const before = await getUsableFacts(admin, kids);
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((f) => f.status !== "PENDIENTE_APROBACION" && f.value)).toBe(true);

    const created = await createKbEntry(admin, kids, { category: "PRECIOS", field: "TEST precio consulta", value: "$999", isSensitive: true });
    expect(created.status).toBe("PENDIENTE_APROBACION"); // sensible: nunca se autoconfirma
    expect((await getUsableFacts(admin, kids)).some((f) => f.id === created.id)).toBe(false);
    expect((await pendingValidation(admin, kids)).some((f) => f.id === created.id)).toBe(true);

    // Fuente oficial sin URL de origen ni evidencia => rechazada
    await expect(approveKbEntry(admin, created.id, { verificationType: "OFICIAL" })).rejects.toThrow(/URL/);
    const ok = await approveKbEntry(admin, created.id, { verificationType: "OFICIAL", evidenceUrl: "https://example.com/precio", note: "Verificado" });
    expect(ok.status).toBe("CONFIRMADO_OFICIAL");
    expect(ok.approvedById).toBe(admin.userId);
    expect((await getUsableFacts(admin, kids)).some((f) => f.id === created.id)).toBe(true);

    // Editar un dato confirmado lo regresa a pendiente (nueva versión => nueva validación)
    const edited = await editKbEntry(admin, created.id, { field: created.field, value: "$1,099" });
    expect(edited.status).toBe("PENDIENTE_APROBACION");
    expect((await getUsableFacts(admin, kids)).some((f) => f.id === created.id)).toBe(false);

    const rej = await rejectKbEntry(admin, created.id, { note: "Dato de prueba" });
    expect(rej.status).toBe("RECHAZADO");
    await expect(rejectKbEntry(admin, created.id, { note: "otra vez" })).rejects.toThrow();
    await withTenant(admin.tenant, (tx) => tx.kbEntry.delete({ where: { id: created.id } }));
  });
  it("no se puede aprobar un dato vacío", async () => {
    const admin = actorFor("ADMIN", [], await adminUserId());
    const mty = await clientId("perfilat-monterrey");
    const empty = (await pendingValidation(admin, mty)).find((e) => e.value === null)!;
    await expect(approveKbEntry(admin, empty.id, { verificationType: "FOCUS" })).rejects.toThrow(/vacío/);
  });
  it("quien no aprueba solo puede proponer datos pendientes", async () => {
    const mty = await clientId("perfilat-monterrey");
    const creativo = actorFor("CREATIVO", [mty], await adminUserId());
    const e = await createKbEntry(creativo, mty, { category: "OTRO", field: "TEST propuesta", value: "algo" });
    expect(e.status).toBe("PENDIENTE_APROBACION");
    await expect(approveKbEntry(creativo, e.id, { verificationType: "FOCUS" })).rejects.toBeInstanceOf(ForbiddenError);
    await withTenant(actorFor("ADMIN").tenant, (tx) => tx.kbEntry.delete({ where: { id: e.id } }));
  });
});

describe("tareas y proyectos", () => {
  it("flujo de estados, historial, dependencias y concurrencia", async () => {
    const admin = actorFor("ADMIN", [], await adminUserId());
    const cid = await clientId("balanc");
    const proj = await createProject(admin, { clientId: cid, name: "TEST proyecto", status: "ACTIVO" });
    const a = await createTask(admin, { clientId: cid, projectId: proj.id, title: "TEST tarea A" });
    const b = await createTask(admin, { clientId: cid, projectId: proj.id, title: "TEST tarea B" });
    await addDependency(admin, b.id, a.id);
    await expect(addDependency(admin, a.id, b.id)).rejects.toThrow(/ciclo/);

    await expect(changeTaskStatus(admin, a.id, "PENDIENTE", "COMPLETADA")).rejects.toThrow(/No se puede pasar/);
    await changeTaskStatus(admin, a.id, "PENDIENTE", "EN_PROCESO");
    // doble clic: el estado "from" ya no coincide
    await expect(changeTaskStatus(admin, a.id, "PENDIENTE", "EN_PROCESO")).rejects.toThrow();

    await changeTaskStatus(admin, b.id, "PENDIENTE", "EN_PROCESO");
    await expect(changeTaskStatus(admin, b.id, "EN_PROCESO", "EN_REVISION")).rejects.toThrow(/Bloqueada/);
    for (const [f, t] of [["EN_PROCESO", "EN_REVISION"], ["EN_REVISION", "APROBADA"], ["APROBADA", "COMPLETADA"]] as const) await changeTaskStatus(admin, a.id, f, t);
    await changeTaskStatus(admin, b.id, "EN_PROCESO", "EN_REVISION");

    const events = await withTenant(admin.tenant, (tx) => tx.taskEvent.findMany({ where: { taskId: a.id } }));
    expect(events.filter((e) => e.type === "STATUS_CHANGED")).toHaveLength(4);

    expect((await listTasks(admin, { clientId: cid })).length).toBeGreaterThanOrEqual(2);
    expect((await listProjects(admin, { clientId: cid })).some((p) => p.id === proj.id)).toBe(true);
    const cards = await dashboardCards(admin, { clientId: cid });
    expect(cards).toHaveLength(1);
    expect(cards[0]!.activeProjects).toBeGreaterThanOrEqual(1);
    expect(cards[0]!.contentInProduction).toBe(0); // contenidos: ya existe el módulo, sin datos = 0
    expect(cards[0]!.activeCampaigns).toBeNull(); // no se inventan métricas de módulos futuros (campañas)

    await withTenant(admin.tenant, async (tx) => { await tx.task.deleteMany({ where: { clientId: cid } }); await tx.project.delete({ where: { id: proj.id } }); });
  });
  it("las tareas de un cliente no aparecen para quien no tiene acceso", async () => {
    const admin = actorFor("ADMIN", [], await adminUserId());
    const cid = await clientId("balanc");
    const other = await clientId("cintya-ovalle");
    const t = await createTask(admin, { clientId: cid, title: "TEST aislada" });
    const spy = actorFor("COMMUNITY", [other]);
    expect((await listTasks(spy)).some((x) => x.id === t.id)).toBe(false);
    await withTenant(admin.tenant, (tx) => tx.task.delete({ where: { id: t.id } }));
  });
});

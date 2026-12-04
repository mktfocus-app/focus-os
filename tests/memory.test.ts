import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { runCommand, getRun } from "@/server/ai/orchestrator";
import { MEMORY_MAX, MEMORY_RUNS, recentMemory, splitMemory } from "@/server/ai/memory";
import { buildClientContext } from "@/server/ai/context";
import { departmentOverview } from "@/server/modules/departments/service";
import { createTask } from "@/server/modules/tasks/service";
import type { LlmClient, LlmRequest, LlmResponse } from "@/server/ai/llm";
import { actorFor, adminUserId, clientId } from "./helpers";

const admin = async () => actorFor("ADMIN", [], await adminUserId());
async function cleanup() {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.agentRun.deleteMany({});
    await tx.task.deleteMany({});
    await tx.activityLog.deleteMany({ where: { action: { not: { startsWith: "auth." } } } });
  });
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

const done = (t: string): LlmResponse => ({ content: [{ type: "text", text: t }], stopReason: "end_turn", model: "test-model", inputTokens: 10, outputTokens: 5 });
function scripted(texts: string[]) {
  const calls: LlmRequest[] = []; let i = 0;
  const llm: LlmClient = { async complete(req) { calls.push(req); return done(texts[Math.min(i++, texts.length - 1)]!); } };
  return { llm, calls };
}
async function insertRun(clientId: string, data: { status?: "COMPLETED" | "FAILED"; summary?: string | null; daysAgo?: number; instruction?: string; agentKey?: string }) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.agentRun.create({ data: { clientId, agentKey: data.agentKey ?? "creativo", instruction: data.instruction ?? "Instrucción de prueba", status: data.status ?? "COMPLETED", summary: data.summary === undefined ? "Resumen de prueba" : data.summary, createdAt: new Date(Date.now() - (data.daysAgo ?? 0) * 86400000) } });
  });
}

describe("memoria entre ejecuciones", () => {
  it("separa la línea MEMORIA del resultado (también con negritas) y usa el inicio del texto si falta", () => {
    expect(splitMemory("Hice 3 guiones.\n\nMEMORIA: Se entregaron 3 guiones; falta aprobarlos.")).toEqual({ shown: "Hice 3 guiones.", summary: "Se entregaron 3 guiones; falta aprobarlos." });
    expect(splitMemory("Listo.\n**MEMORIA:** Parrilla propuesta.").summary).toBe("Parrilla propuesta.");
    const fb = splitMemory("## Título\n\nTexto del resultado sin línea de memoria.");
    expect(fb.summary).toBe("Título Texto del resultado sin línea de memoria.");
    expect(fb.shown).toContain("## Título");
    expect(splitMemory("MEMORIA: " + "x".repeat(900)).summary).toHaveLength(MEMORY_MAX);
    expect(splitMemory("   ").summary).toBeNull();
  });

  it("guarda el resumen, lo oculta del resultado y lo recuerda en la siguiente ejecución del MISMO cliente", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite"), bal = await clientId("balanc");
    const first = scripted(["Entregué 2 copys.\nMEMORIA: Se guardaron 2 copys de la jornada 5; pendiente aprobación."]);
    const r1 = await runCommand(a, { instruction: "Escribe 2 copys de la jornada 5", clientId: pf, agentKey: "community" }, { llm: first.llm });
    expect(r1.status).toBe("COMPLETED");
    expect(r1.text).not.toMatch(/MEMORIA/);
    const run = await getRun(a, r1.runId);
    expect(run.summary).toBe("Se guardaron 2 copys de la jornada 5; pendiente aprobación.");
    expect(run.result).toBe("Entregué 2 copys.");

    const next = scripted(["ok"]);
    await runCommand(a, { instruction: "Continúa con la parrilla", clientId: pf, agentKey: "creativo" }, { llm: next.llm });
    expect(next.calls[0]!.system).toMatch(/MEMORIA: TRABAJO RECIENTE[\s\S]*Agente Community Manager: «Escribe 2 copys de la jornada 5» → Se guardaron 2 copys/);
    expect(next.calls[0]!.system).toMatch(/NO son datos confirmados/);

    // otro cliente NO ve la memoria de este
    const other = scripted(["ok"]);
    await runCommand(a, { instruction: "Resume el trabajo", clientId: bal, agentKey: "administrativo" }, { llm: other.llm });
    expect(other.calls[0]!.system).not.toMatch(/jornada 5/);
    expect(other.calls[0]!.system).toMatch(/sin ejecuciones previas/);
  });

  it("solo recuerda ejecuciones completadas, de los últimos 60 días y las 8 más recientes", async () => {
    const a = await admin();
    const cid = await clientId("power-flag-elite");
    await insertRun(cid, { status: "FAILED", summary: "FALLIDA no debe verse" });
    await insertRun(cid, { daysAgo: 90, summary: "VIEJA no debe verse" });
    await insertRun(cid, { summary: null });
    for (let i = 0; i < 10; i++) await insertRun(cid, { daysAgo: i, summary: `Resumen ${i}` });
    const mem = await recentMemory(a, cid);
    expect(mem).toHaveLength(MEMORY_RUNS);
    expect(mem[0]!.summary).toBe("Resumen 0");
    expect(JSON.stringify(mem)).not.toMatch(/FALLIDA|VIEJA/);
    const ctx = (await buildClientContext(a, cid))!.text;
    expect(ctx).toMatch(/Resumen 0/);
    expect(ctx).not.toMatch(/Resumen 9/);
  });

  it("aislamiento: un usuario sin acceso al cliente no ve su memoria", async () => {
    const pf = await clientId("power-flag-elite");
    await insertRun(pf, { summary: "Secreto del cliente A" });
    const other = actorFor("COMMUNITY", [await clientId("balanc")], await adminUserId());
    expect(await recentMemory(other, pf)).toHaveLength(0);
  });
});

describe("departamentos", () => {
  it("muestra los 5 departamentos con sus agentes y especialidades", async () => {
    const d = await departmentOverview(await admin());
    expect(d.map((x) => x.key).sort()).toEqual(["ADMINISTRACION", "COMMUNITY", "CREATIVO", "INVESTIGACION", "PRODUCCION"]);
    const inv = d.find((x) => x.key === "INVESTIGACION")!;
    expect(inv.agents.map((a) => a.key)).toEqual(["investigacion"]);
    expect(inv.agents[0]!.skills.length).toBeGreaterThan(0);
    expect(d.find((x) => x.key === "COMMUNITY")!.agents[0]!.skills.map((s) => s.key)).toContain("meta_ads");
  });

  it("cuenta tareas por departamento y solo de los clientes del usuario; el equipo solo con users:read", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite"), bal = await clientId("balanc");
    const creativo = await prisma.department.findUniqueOrThrow({ where: { key: "CREATIVO" } });
    await createTask(a, { clientId: pf, departmentId: creativo.id, title: "TEST tarea creativa", description: "", priority: "MEDIA", dueDate: "2020-01-01" });
    await createTask(a, { clientId: bal, departmentId: creativo.id, title: "TEST otra", description: "", priority: "MEDIA", dueDate: "" });
    const all = (await departmentOverview(a)).find((x) => x.key === "CREATIVO")!;
    expect(all.tasks).toMatchObject({ open: 2, overdue: 1 });
    expect(all.team.map((u) => u.role)).not.toContain("Administrador");

    const limited = actorFor("COMMUNITY", [bal], await adminUserId());
    const mine = (await departmentOverview(limited)).find((x) => x.key === "CREATIVO")!;
    expect(mine.tasks.open).toBe(1);
    expect(mine.team).toHaveLength(0); // COMMUNITY no tiene users:read

    await insertRun(pf, { summary: "x", agentKey: "creativo", instruction: "Guion del reel" });
    expect((await departmentOverview(a)).find((x) => x.key === "CREATIVO")!.recentRuns[0]!.instruction).toBe("Guion del reel");
    expect((await departmentOverview(limited)).find((x) => x.key === "CREATIVO")!.recentRuns).toHaveLength(0);
  });
});

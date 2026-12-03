import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { withTenant } from "@/server/db/tenant";
import { runCommand, LIMITS, getRun } from "@/server/ai/orchestrator";
import { setAiPaused } from "@/server/ai/settings";
import type { LlmClient, LlmRequest, LlmResponse } from "@/server/ai/llm";
import { createProject } from "@/server/modules/projects/service";
import { createContentItem } from "@/server/modules/content/service";
import { decideApproval, requestContentApproval } from "@/server/modules/approvals/service";
import { NotFoundError } from "@/server/auth/actor";
import { actorFor, adminUserId, clientId } from "./helpers";

const admin = async () => actorFor("ADMIN", [], await adminUserId());

/** LLM guionizado SOLO para pruebas: devuelve respuestas predefinidas y captura lo que recibe. */
function scripted(replies: Array<LlmResponse | ((req: LlmRequest) => LlmResponse)>) {
  const calls: LlmRequest[] = [];
  let i = 0;
  const llm: LlmClient = { async complete(req) { calls.push(req); const r = replies[Math.min(i++, replies.length - 1)]!; return typeof r === "function" ? r(req) : r; } };
  return { llm, calls };
}
const res = (content: LlmResponse["content"], stopReason: string, extra: Partial<LlmResponse> = {}): LlmResponse => ({ content, stopReason, model: "test-model", inputTokens: 100, outputTokens: 50, ...extra });
const use = (id: string, name: string, input: unknown) => res([{ type: "tool_use", id, name, input }], "tool_use");
const done = (text: string) => res([{ type: "text", text }], "end_turn");

async function cleanup() {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.contentCalendar.deleteMany({});
    await tx.approval.deleteMany({});
    await tx.contentItem.deleteMany({ where: { OR: [{ agentKey: { not: null } }, { title: { startsWith: "TEST" } }] } });
    await tx.kbEntry.deleteMany({ where: { source: { startsWith: "Propuesta de" } } });
    await tx.task.deleteMany({}); await tx.project.deleteMany({});
    await tx.agentRun.deleteMany({});
    await tx.activityLog.deleteMany({ where: { action: { not: { startsWith: "auth." } } } });
    await tx.agent.updateMany({ data: { isPaused: false } });
  });
  await prisma.systemSetting.deleteMany({});
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

describe("orquestador", () => {
  it("ejecuta herramientas reales, guarda resultados y registra cada llamada", async () => {
    const a = await admin();
    const kids = await clientId("perfilat-kids");
    const { llm, calls } = scripted([
      use("t1", "save_content", { kind: "GUION", title: "Reel hábitos saludables", body: "Hook: …" }),
      use("t2", "create_task", { title: "Revisión profesional del guion", priority: "ALTA", due_date: "2026-12-20" }),
      done("Listo: guion guardado y tarea creada."),
    ]);
    const r = await runCommand(a, { instruction: "Crea un guion de Reel sobre hábitos saludables", clientId: kids, agentKey: "creativo" }, { llm });
    expect(r.status).toBe("COMPLETED");
    expect(r.text).toContain("guion guardado");

    const run = await getRun(a, r.runId);
    expect(run.steps).toBe(3);
    expect(run.toolCalls.map((t) => t.tool)).toEqual(["save_content", "create_task"]);
    expect(run.toolCalls.every((t) => t.ok)).toBe(true);

    const items = await withTenant(a.tenant, (tx) => tx.contentItem.findMany({ where: { runId: r.runId } }));
    expect(items).toHaveLength(1);
    expect(items[0]!.clientId).toBe(kids);
    expect(items[0]!.status).toBe("REQUIERE_REVISION_PROFESIONAL"); // cliente de salud
    const tasks = await withTenant(a.tenant, (tx) => tx.task.findMany({ where: { clientId: kids } }));
    expect(tasks).toHaveLength(1);

    // El modelo solo recibe lo del cliente: sin datos de otras marcas, y lo pendiente va marcado.
    const sys = calls[0]!.system;
    expect(sys).toContain("PerfilAT Kids");
    expect(sys).toContain("DATOS NO CONFIRMADOS");
    expect(sys).toContain("FALTA EL DATO");
    for (const other of ["Power Flag", "BalanC", "Revolution", "Cintya", "Saltillo", "Puerto Vallarta", "FOCUS Entertainment"]) expect(sys).not.toContain(other);
  });

  it("el cliente lo fija el orquestador: el modelo no puede escribir en otro cliente", async () => {
    const a = await admin();
    const kids = await clientId("perfilat-kids");
    const cintya = await clientId("cintya-ovalle");
    const foreign = await createProject(a, { clientId: cintya, name: "TEST proyecto ajeno" });
    const { llm } = scripted([
      use("t1", "save_content", { kind: "COPY", title: "Copy de prueba", body: "x", project_id: foreign.id, client_id: cintya }),
      done("fin"),
    ]);
    const r = await runCommand(a, { instruction: "Escribe un copy", clientId: kids, agentKey: "community" }, { llm });
    const run = await getRun(a, r.runId);
    expect(run.toolCalls[0]!.ok).toBe(false); // proyecto de otro cliente rechazado
    expect(run.toolCalls[0]!.error).toMatch(/proyecto no pertenece/i);
    expect(await withTenant(a.tenant, (tx) => tx.contentItem.count({ where: { clientId: cintya } }))).toBe(0);
  });

  it("un agente no puede usar herramientas que no le corresponden", async () => {
    const a = await admin();
    const mty = await clientId("perfilat-monterrey");
    const { llm } = scripted([use("t1", "propose_kb_update", { category: "PRECIOS", field: "x", value: "1", source: "y" }), done("ok")]);
    const r = await runCommand(a, { instruction: "Actualiza precios", clientId: mty, agentKey: "creativo" }, { llm });
    const run = await getRun(a, r.runId);
    expect(run.toolCalls[0]!.ok).toBe(false);
    expect(run.toolCalls[0]!.error).toMatch(/no está disponible/);
  });

  it("las propuestas del Agente 0 siempre quedan PENDIENTES, aunque el usuario sea administrador", async () => {
    const a = await admin();
    const bal = await clientId("balanc");
    const { llm } = scripted([
      use("t1", "propose_kb_update", { category: "PRECIOS", field: "Consulta inicial (TEST)", value: "$500", source: "Directorio", is_sensitive: true }),
      use("t2", "propose_kb_update", { category: "SUCURSALES", field: "Nueva sucursal (TEST)", value: "Centro", source: "Mensaje del usuario" }),
      done("Propuestas registradas."),
    ]);
    const r = await runCommand(a, { instruction: "Encontré estos datos, regístralos", clientId: bal, agentKey: "investigacion" }, { llm });
    expect(r.status).toBe("COMPLETED");
    const rows = await withTenant(a.tenant, (tx) => tx.kbEntry.findMany({ where: { clientId: bal, source: { startsWith: "Propuesta de" } } }));
    expect(rows).toHaveLength(2);
    expect(rows.every((e) => e.status === "PENDIENTE_APROBACION" && e.verificationType === "NINGUNA" && !e.approvedById)).toBe(true);
  });

  it("la búsqueda web solo la reciben Agente 0, Creativo y Community, y solo con cliente seleccionado", async () => {
    const a = await admin();
    const bal = await clientId("balanc");
    const names = (calls: LlmRequest[]) => (calls[0]!.tools ?? []).map((t) => t.name);
    const inv = scripted([done("ok")]);
    await runCommand(a, { instruction: "Completa el expediente", clientId: bal, agentKey: "investigacion" }, { llm: inv.llm });
    expect(names(inv.calls)).toContain("web_search");
    for (const agentKey of ["creativo", "community"] as const) {
      const w = scripted([done("ok")]);
      await runCommand(a, { instruction: "Propón ideas con tendencias actuales", clientId: bal, agentKey }, { llm: w.llm });
      expect(names(w.calls)).toContain("web_search");
      expect(((w.calls[0]!.tools ?? []).find((t) => t.name === "web_search") as { max_uses?: number }).max_uses).toBe(5);
    }
    for (const agentKey of ["produccion", "administrativo"] as const) {
      const n = scripted([done("ok")]);
      await runCommand(a, { instruction: "Dame un resumen del estado actual", clientId: bal, agentKey }, { llm: n.llm });
      expect(names(n.calls)).not.toContain("web_search");
    }
    const sinCliente = scripted([done("ok")]);
    await runCommand(a, { instruction: "Completa el expediente", agentKey: "investigacion" }, { llm: sinCliente.llm });
    expect(names(sinCliente.calls)).not.toContain("web_search");
    process.env.AI_WEB_SEARCH = "0";
    try {
      const off = scripted([done("ok")]);
      await runCommand(a, { instruction: "Completa el expediente", clientId: bal, agentKey: "investigacion" }, { llm: off.llm });
      expect(names(off.calls)).not.toContain("web_search");
    } finally { delete process.env.AI_WEB_SEARCH; }
  });

  it("búsqueda web: registra consultas y páginas, continúa tras pause_turn y lo hallado queda PENDIENTE", async () => {
    const a = await admin();
    const bal = await clientId("balanc");
    const { llm, calls } = scripted([
      res([{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "BalanC sucursales" } },
           { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", title: "BalanC", url: "https://example.com/balanc" }] }], "pause_turn"),
      use("t1", "propose_kb_update", { category: "SUCURSALES", field: "Sucursal web (TEST)", value: "Centro", source: "Sitio oficial", source_url: "https://example.com/balanc" }),
      done("Propuesta registrada con su URL."),
    ]);
    const r = await runCommand(a, { instruction: "Completa las sucursales con búsqueda web", clientId: bal, agentKey: "investigacion" }, { llm });
    expect(r.status).toBe("COMPLETED");
    // tras pause_turn el contenido del asistente se devuelve tal cual (sin mensaje de usuario intermedio)
    expect(calls).toHaveLength(3);
    expect(calls[1]!.messages.slice(0, 3).map((m) => m.role)).toEqual(["user", "assistant", "assistant"]);
    const run = await getRun(a, r.runId);
    expect(run.toolCalls.some((t) => t.tool === "web_search" && JSON.stringify(t.input).includes("BalanC sucursales"))).toBe(true);
    expect(run.toolCalls.some((t) => t.tool === "web_search_result" && JSON.stringify(t.output).includes("example.com/balanc"))).toBe(true);
    const rows = await withTenant(a.tenant, (tx) => tx.kbEntry.findMany({ where: { clientId: bal, source: { startsWith: "Propuesta de" } } }));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("PENDIENTE_APROBACION");
  });

  it("Creativo y Community proponen entradas de calendario que SIEMPRE quedan PLANEADAS, aunque el contenido ya esté aprobado", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite");
    const item = await createContentItem(a, { clientId: pf, kind: "COPY", title: "TEST copy aprobado", body: "Texto aprobado" });
    await decideApproval(a, (await requestContentApproval(a, item.id)).id, { decision: "APROBADA" });
    for (const agentKey of ["creativo", "community"] as const) {
      const { llm } = scripted([
        use("t1", "propose_calendar_entry", { platform: "INSTAGRAM", scheduled_at: "2026-12-20T10:00", content_id: item.id, notes: "Jornada 5" }),
        use("t2", "propose_calendar_entry", { platform: "TIKTOK", scheduled_at: "2026-12-21T18:30", title: "Idea: reel de entrenamiento" }),
        use("t3", "list_calendar", { month: "2026-12" }),
        done("Parrilla propuesta."),
      ]);
      const r = await runCommand(a, { instruction: "Propón la parrilla de diciembre", clientId: pf, agentKey }, { llm });
      expect(r.status).toBe("COMPLETED");
      const rows = await withTenant(a.tenant, (tx) => tx.contentCalendar.findMany({ where: { clientId: pf, notes: { startsWith: "Propuesto por" } } }));
      expect(rows.length).toBeGreaterThanOrEqual(2);
      expect(rows.every((e) => e.status === "PLANEADO")).toBe(true);
      await withTenant(a.tenant, (tx) => tx.contentCalendar.deleteMany({}));
    }
    // Producción y Administrativo no tienen la herramienta
    const { llm } = scripted([use("t1", "propose_calendar_entry", { platform: "INSTAGRAM", scheduled_at: "2026-12-20T10:00", title: "x y z" }), done("ok")]);
    const r2 = await runCommand(a, { instruction: "Programa algo en el calendario", clientId: pf, agentKey: "produccion" }, { llm });
    expect((await getRun(a, r2.runId)).toolCalls[0]!.error).toMatch(/no está disponible/);
  });

  it("sin ANTHROPIC_API_KEY queda BLOQUEADA y no simula nada", async () => {
    const a = await admin();
    const saved = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
    try {
      const r = await runCommand(a, { instruction: "Genera la parrilla mensual", clientId: await clientId("balanc"), agentKey: "creativo" });
      expect(r.status).toBe("BLOCKED");
      expect(r.text).toMatch(/ANTHROPIC_API_KEY/);
      expect((await getRun(a, r.runId)).status).toBe("BLOCKED");
    } finally { if (saved) process.env.ANTHROPIC_API_KEY = saved; }
  });

  it("pausa global y pausa individual bloquean la ejecución", async () => {
    const a = await admin();
    const cid = await clientId("balanc");
    const { llm, calls } = scripted([done("no debería llegar")]);
    await setAiPaused(true, a.userId);
    expect((await runCommand(a, { instruction: "Hola, genera algo", clientId: cid, agentKey: "creativo" }, { llm })).status).toBe("BLOCKED");
    await setAiPaused(false, a.userId);
    await prisma.agent.update({ where: { key: "creativo" }, data: { isPaused: true } });
    const r2 = await runCommand(a, { instruction: "Hola, genera algo", clientId: cid, agentKey: "creativo" }, { llm });
    expect(r2.status).toBe("BLOCKED");
    expect(r2.text).toMatch(/pausa/);
    expect(calls).toHaveLength(0); // el modelo nunca se invocó
  });

  it("detiene bucles infinitos por límite de pasos", async () => {
    const a = await admin();
    const { llm, calls } = scripted([use("t", "list_tasks", {})]);
    const r = await runCommand(a, { instruction: "Revisa tareas sin parar", clientId: await clientId("balanc"), agentKey: "administrativo" }, { llm });
    expect(r.status).toBe("FAILED");
    expect(r.text).toMatch(/límite/);
    expect(calls.length).toBe(LIMITS.maxSteps);
  });

  it("interpreta la instrucción con el enrutador; si el cliente es ambiguo opera en modo general sin herramientas de cliente", async () => {
    const a = await admin();
    const { llm, calls } = scripted([
      done('{"agent":"administrativo","client":null,"reason":"pregunta general"}'),
      done("Resumen general."),
    ]);
    const r = await runCommand(a, { instruction: "¿Qué tareas están atrasadas en todos los clientes?" }, { llm });
    expect(r.status).toBe("COMPLETED");
    expect(calls[0]!.system).toMatch(/enrutador/);
    expect(calls[0]!.messages[0]!.content).toContain("perfilat-monterrey"); // ve nombres, no contenido
    const names = (calls[1]!.tools ?? []).map((t) => t.name);
    expect(names).toContain("clients_overview");
    expect(names).not.toContain("create_task");
    expect(names).not.toContain("save_content");
    expect(calls[1]!.system).toContain("MODO GENERAL");
    expect(calls[1]!.system).not.toContain("Frase de marca");
  });

  it("el enrutador identifica cliente y agente", async () => {
    const a = await admin();
    const { llm, calls } = scripted([done('{"agent":"creativo","client":"power-flag-elite","reason":"parrilla"}'), done("Parrilla lista.")]);
    const r = await runCommand(a, { instruction: "Genera la parrilla mensual de Power Flag Elite" }, { llm });
    expect(r.status).toBe("COMPLETED");
    expect((await getRun(a, r.runId)).client?.tradeName).toBe("Power Flag Elite");
    expect(calls[1]!.system).toContain("Super Star Elite");
    expect(calls[1]!.system).not.toContain("PerfilAT");
  });

  it("un usuario acotado no puede ejecutar sobre clientes ajenos", async () => {
    const mine = await clientId("balanc"), other = await clientId("cintya-ovalle");
    const staff = actorFor("CREATIVO", [mine], await adminUserId());
    await expect(runCommand(staff, { instruction: "Genera un guion", clientId: other, agentKey: "creativo" }, { llm: scripted([done("x")]).llm })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("maneja rechazos del modelo con un error claro", async () => {
    const a = await admin();
    const { llm } = scripted([res([], "refusal")]);
    const r = await runCommand(a, { instruction: "Genera algo raro", clientId: await clientId("balanc"), agentKey: "creativo" }, { llm });
    expect(r.status).toBe("FAILED");
    expect(r.text).toMatch(/rechaz/);
  });
});

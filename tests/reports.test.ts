import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { agencyReport, clientReport, csvCell, monthRange, parseMonth, reportCsv, shiftMonth, summaryLines } from "@/server/modules/reports/service";
import { DomainError, ForbiddenError, NotFoundError } from "@/server/auth/actor";
import { actorFor, adminUserId, clientId } from "./helpers";

const admin = async () => actorFor("ADMIN", [], await adminUserId());
const at = (s: string) => new Date(s);
const sys = async <T>(fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>) =>
  prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`; return fn(tx); });

async function cleanup() {
  await sys(async (tx) => {
    await tx.approval.deleteMany({}); await tx.contentCalendar.deleteMany({}); await tx.creativeAsset.deleteMany({});
    await tx.contentItem.deleteMany({ where: { OR: [{ title: { startsWith: "RPT" } }, { title: { startsWith: "=RPT" } }] } });
    await tx.task.deleteMany({}); await tx.agentRun.deleteMany({}); await tx.kbEntry.deleteMany({ where: { field: { startsWith: "RPT" } } });
  });
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

async function seed() {
  const pf = await clientId("power-flag-elite"), other = await clientId("balanc"), uid = await adminUserId();
  await sys(async (tx) => {
    const mkContent = (clientId: string, title: string, createdAt: string, agentKey: string | null = null, kind = "COPY") =>
      tx.contentItem.create({ data: { clientId, title, kind, body: "x", createdAt: at(createdAt), agentKey } });
    // noviembre: 3 (2 de agente, 1 manual) · límites exactos: 1 nov 05:59Z es OCTUBRE, 1 dic 06:00Z es DICIEMBRE
    const a = await mkContent(pf, "RPT copy 1", "2026-11-05T18:00:00Z", "creativo");
    await mkContent(pf, "RPT guion 1", "2026-11-10T18:00:00Z", "creativo", "GUION");
    await mkContent(pf, "RPT manual", "2026-11-20T18:00:00Z");
    await mkContent(pf, "RPT limite octubre", "2026-11-01T05:59:00Z");
    await mkContent(pf, "RPT limite diciembre", "2026-12-01T06:00:00Z");
    await mkContent(other, "RPT otro cliente", "2026-11-05T18:00:00Z"); // no debe contarse
    const ap = (status: "APROBADA" | "RECHAZADA" | "PENDIENTE", created: string, decided: string | null) =>
      tx.approval.create({ data: { clientId: pf, level: "REVISION", actionType: "content.approve", actionPayload: {}, actionHash: "h", status, contentItemId: a.id, createdAt: at(created), decidedAt: decided ? at(decided) : null, decidedById: decided ? uid : null } });
    await ap("APROBADA", "2026-11-09T12:00:00Z", "2026-11-10T12:00:00Z"); // 24 h
    await ap("RECHAZADA", "2026-11-12T12:00:00Z", "2026-11-12T14:00:00Z"); // 2 h → promedio 13 h
    await ap("PENDIENTE", "2026-11-15T12:00:00Z", null);
    await tx.approval.create({ data: { clientId: pf, level: "AUTOMATICO", actionType: "content.approve", actionPayload: {}, actionHash: "h2", status: "APROBADA", contentItemId: a.id, createdAt: at("2026-11-11T12:00:00Z"), decidedAt: at("2026-11-11T12:00:00Z") } }); // automática: no es decisión humana
    const cal = (status: string, platform: string, when: string) => tx.contentCalendar.create({ data: { clientId: pf, platform, status, scheduledAt: at(when), title: `RPT ${status}` } });
    await cal("PUBLICADO", "INSTAGRAM", "2026-11-03T18:00:00Z"); await cal("PROGRAMADO", "TIKTOK", "2026-11-05T18:00:00Z");
    await cal("PLANEADO", "INSTAGRAM", "2026-11-08T18:00:00Z"); await cal("CANCELADO", "FACEBOOK", "2026-11-09T18:00:00Z");
    const task = (title: string, createdAt: string, completedAt: string | null) => tx.task.create({ data: { clientId: pf, title, createdAt: at(createdAt), status: completedAt ? "COMPLETADA" : "PENDIENTE", completedAt: completedAt ? at(completedAt) : null } });
    await task("RPT tarea nov hecha", "2026-11-02T18:00:00Z", "2026-11-04T18:00:00Z"); await task("RPT tarea nov abierta", "2026-11-03T18:00:00Z", null);
    await task("RPT tarea oct hecha", "2026-10-02T18:00:00Z", "2026-10-04T18:00:00Z");
    await tx.agentRun.create({ data: { clientId: pf, agentKey: "creativo", instruction: "x", status: "COMPLETED", inputTokens: 100, outputTokens: 50, createdAt: at("2026-11-06T18:00:00Z") } });
    await tx.agentRun.create({ data: { clientId: pf, agentKey: "creativo", instruction: "y", status: "FAILED", createdAt: at("2026-11-07T18:00:00Z") } });
    const kb = await tx.kbEntry.create({ data: { clientId: pf, category: "SERVICIOS", field: "RPT dato", value: "v", status: "CONFIRMADO_OFICIAL", verificationType: "OFICIAL", approvedAt: at("2026-11-12T18:00:00Z") } });
      await tx.kbEntryEvent.create({ data: { entryId: kb.id, clientId: pf, action: "APROBADO", createdAt: at("2026-11-12T18:00:00Z") } }); // aprobación real
      await tx.kbEntryEvent.create({ data: { entryId: kb.id, clientId: pf, action: "CREADO", createdAt: at("2026-11-12T17:00:00Z") } }); // una creación no es una validación
      // un dato precargado con fecha de aprobación en noviembre pero SIN evento de aprobación: no cuenta
      await tx.kbEntry.create({ data: { clientId: pf, category: "SERVICIOS", field: "RPT precargado", value: "v", status: "PROPORCIONADO_POR_FOCUS", verificationType: "FOCUS", approvedAt: at("2026-11-13T18:00:00Z") } });
    await tx.creativeAsset.create({ data: { clientId: pf, name: "logo.png", storagePath: "db", createdAt: at("2026-11-15T18:00:00Z") } });
  });
  return { pf, other };
}

describe("meses y CSV", () => {
  it("los meses se cortan en hora de Monterrey (UTC-6)", () => {
    expect(monthRange("2026-11")).toEqual({ from: at("2026-11-01T06:00:00Z"), to: at("2026-12-01T06:00:00Z") });
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(parseMonth("2026-02")).toEqual({ y: 2026, mo: 2 });
    for (const bad of ["2026-13", "2026-00", "26-11", "noviembre", ""]) expect(() => monthRange(bad)).toThrow(DomainError);
  });
  it("las celdas CSV escapan comillas y bloquean fórmulas de Excel", () => {
    expect(csvCell('Dijo "hola", y se fue')).toBe('"Dijo ""hola"", y se fue"');
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    for (const f of ["=1+1", "+1", "-1", "@SUM(A1)"]) expect(csvCell(f).startsWith("'")).toBe(true);
    expect(csvCell(null)).toBe(""); expect(csvCell("línea 1\nlínea 2")).toBe('"línea 1\nlínea 2"');
  });
});

describe("reporte de un cliente", () => {
  it("calcula cada cifra del mes con sus límites exactos, sin mezclar clientes", async () => {
    const { pf } = await seed();
    const r = await clientReport(await admin(), pf, "2026-11");
    const c = r.current, p = r.previous;
    // Contenidos: 3 de noviembre. Los de 05:59Z del 1 nov (= 31 oct en Monterrey) y 06:00Z del 1 dic NO cuentan; el de otro cliente tampoco.
    expect(c.contents).toMatchObject({ total: 3, fromAgents: 2, manual: 1, byKind: { COPY: 2, GUION: 1 } });
    expect(p.contents.total).toBe(1); // el del límite cae en octubre
    // Aprobaciones: solo las decisiones humanas (la automática no cuenta); promedio de (24 h + 2 h) / 2
    expect(c.approvals).toMatchObject({ requested: 4, approved: 1, rejected: 1 });
    expect(c.approvals.avgHours).toBeCloseTo(13, 5);
    // Calendario: las canceladas cuentan en el estado pero no en las plataformas
    expect(c.calendar).toMatchObject({ total: 4, published: 1, byStatus: { PUBLICADO: 1, PROGRAMADO: 1, PLANEADO: 1, CANCELADO: 1 }, byPlatform: { INSTAGRAM: 2, TIKTOK: 1 } });
    expect(c.tasks).toEqual({ created: 2, completed: 1 });
    expect(p.tasks).toEqual({ created: 1, completed: 1 });
    expect(c.kbApproved).toBe(1); expect(c.files).toBe(1);
    expect(c.agents).toEqual([{ agentKey: "creativo", runs: 2, completed: 1, failed: 1, tokens: 150 }]);
    expect(r.now).toMatchObject({ openTasks: 1, pendingApprovals: 1, inProduction: 5 });
    expect(r.now.pendingKb).toBeGreaterThan(0);
    expect(r.lists.contents.map((x) => x.title)).toEqual(["RPT copy 1", "RPT guion 1", "RPT manual"]);
    expect(r.lists.entries).toHaveLength(4); expect(r.lists.done.map((x) => x.title)).toEqual(["RPT tarea nov hecha"]);
    expect(r.label).toBe("Noviembre de 2026"); expect(r.previousLabel).toBe("Octubre de 2026");
  });

  it("el resumen se redacta con las cifras reales y avisa que no hay métricas de redes", async () => {
    const { pf } = await seed();
    const text = summaryLines(await clientReport(await admin(), pf, "2026-11")).join("\n");
    expect(text).toContain("se produjeron 3 (+200 % frente al mes anterior); 2 los generó un agente IA y 1 se capturaron a mano");
    expect(text).toContain("se resolvieron 2 (1 aprobadas, 1 rechazadas)");
    expect(text).toContain("13.0 horas");
    expect(text).toContain("4 entradas en el mes; 1 marcadas como publicadas, 1 programadas y 1 aún planeadas");
    expect(text).toContain("se completaron 1 (igual que el mes anterior)");
    expect(text).toContain("no disponibles");
  });

  it("un mes sin datos da ceros, sin errores ni divisiones raras", async () => {
    const pf = await clientId("power-flag-elite");
    const r = await clientReport(await admin(), pf, "2030-01");
    expect(r.current.contents.total).toBe(0); expect(r.current.approvals.avgHours).toBeNull(); expect(r.current.agents).toEqual([]);
    const text = summaryLines(r).join("\n");
    expect(text).toContain("se produjeron 0"); expect(text).toContain("no se resolvió ninguna"); expect(text).not.toMatch(/NaN|Infinity/);
  });

  it("CSV con el detalle del mes, con BOM, y títulos que parecen fórmulas neutralizados", async () => {
    const { pf } = await seed();
    await sys((tx) => tx.contentItem.create({ data: { clientId: pf, title: "=RPT SUMA(1+1)", kind: "COPY", body: "x", createdAt: at("2026-11-21T18:00:00Z") } }));
    const csv = reportCsv(await clientReport(await admin(), pf, "2026-11"));
    expect(csv.startsWith("\uFEFFTipo,Fecha,Título")).toBe(true);
    expect(csv).toContain("Contenido,"); expect(csv).toContain("Publicación,"); expect(csv).toContain("Tarea completada,");
    expect(csv).toContain(",'=RPT SUMA(1+1),"); // la celda quedó precedida por comilla simple: Excel no la ejecuta
    expect(csv).not.toMatch(/,=RPT/);
  });
});

describe("comparativo, permisos y aislamiento", () => {
  it("el comparativo suma por cliente y cada usuario solo ve sus clientes", async () => {
    const { pf, other } = await seed();
    const rows = await agencyReport(await admin(), "2026-11");
    expect(rows.find((x) => x.id === pf)).toMatchObject({ contents: 3, decided: 2, published: 1, scheduled: 1, tasksDone: 1, agentRuns: 2, pendingApprovals: 1, openTasks: 1 });
    expect(rows.find((x) => x.id === other)).toMatchObject({ contents: 1, decided: 0 });
    const limited = actorFor("COMMUNITY", [other], await adminUserId());
    const mine = await agencyReport(limited, "2026-11");
    expect(mine.map((x) => x.id)).toEqual([other]);
    await expect(clientReport(limited, pf, "2026-11")).rejects.toBeInstanceOf(NotFoundError); // el cliente no existe para él
  });
  it("sin permiso de reportes no se ve nada", async () => {
    const pf = await clientId("power-flag-elite");
    const nobody = actorFor("CLIENTE", [pf], await adminUserId());
    await expect(clientReport(nobody, pf, "2026-11")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(agencyReport(nobody, "2026-11")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

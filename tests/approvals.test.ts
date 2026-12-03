import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { withTenant } from "@/server/db/tenant";
import { createContentItem, setContentStatus, updateContent } from "@/server/modules/content/service";
import { approvalLevelFor, contentHash, decideApproval, listApprovals, requestContentApproval } from "@/server/modules/approvals/service";
import { createCalendarEntry, listCalendar, setCalendarStatus } from "@/server/modules/calendar/service";
import { ForbiddenError, NotFoundError } from "@/server/auth/actor";
import { dashboardCards } from "@/server/modules/dashboard/service";
import { actorFor, adminUserId, clientId } from "./helpers";

const admin = async () => actorFor("ADMIN", [], await adminUserId());
const WHEN = "2026-12-15T10:00:00-06:00";

async function cleanup() {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.contentCalendar.deleteMany({});
    await tx.approval.deleteMany({});
    await tx.contentItem.deleteMany({ where: { title: { startsWith: "TEST" } } });
    await tx.activityLog.deleteMany({ where: { action: { not: { startsWith: "auth." } } } });
  });
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

const mk = async (slug: string, kind = "COPY", body = "Texto de prueba") =>
  createContentItem(await admin(), { clientId: await clientId(slug), kind, title: `TEST ${kind} ${slug}`, body });
const statusOf = async (id: string) => (await withTenant((await admin()).tenant, (tx) => tx.contentItem.findUniqueOrThrow({ where: { id } }))).status;

describe("niveles y huella", () => {
  it("el nivel depende del cliente y del tipo de contenido", () => {
    expect(approvalLevelFor({ requiresProfessionalReview: true }, "COPY")).toBe("OBLIGATORIA");
    expect(approvalLevelFor({ requiresProfessionalReview: false }, "COPY")).toBe("REVISION");
    expect(approvalLevelFor({ requiresProfessionalReview: false }, "BRIEF_VIDEO")).toBe("AUTOMATICO");
  });
  it("la huella cambia con cualquier cambio de texto", () => {
    const a = contentHash({ kind: "COPY", title: "t", body: "uno" });
    expect(a).toBe(contentHash({ kind: "COPY", title: "t", body: "uno" }));
    expect(a).not.toBe(contentHash({ kind: "COPY", title: "t", body: "uno." }));
  });
});

describe("aprobaciones", () => {
  it("nivel AUTOMATICO (brief interno) se aprueba solo; lo demás queda pendiente", async () => {
    const a = await admin();
    const brief = await mk("power-flag-elite", "BRIEF_VIDEO");
    const ap = await requestContentApproval(a, brief.id);
    expect(ap.status).toBe("APROBADA");
    expect(await statusOf(brief.id)).toBe("APROBADO");
    const copy = await mk("power-flag-elite", "COPY");
    const ap2 = await requestContentApproval(a, copy.id);
    expect(ap2.status).toBe("PENDIENTE");
    expect(await statusOf(copy.id)).toBe("BORRADOR");
  });

  it("solo quien tiene approvals:decide puede decidir; los agentes no tienen forma de hacerlo", async () => {
    const a = await admin();
    const c = await mk("power-flag-elite");
    const ap = await requestContentApproval(a, c.id);
    const community = actorFor("COMMUNITY", [await clientId("power-flag-elite")], await adminUserId());
    await expect(decideApproval(community, ap.id, { decision: "APROBADA" })).rejects.toBeInstanceOf(ForbiddenError);
    await decideApproval(a, ap.id, { decision: "APROBADA" });
    expect(await statusOf(c.id)).toBe("APROBADO");
    await expect(decideApproval(a, ap.id, { decision: "APROBADA" })).rejects.toThrow(/ya fue resuelta/);
  });

  it("nivel OBLIGATORIA (salud) exige anotar quién hizo la revisión profesional; rechazar exige motivo", async () => {
    const a = await admin();
    const c = await mk("perfilat-kids");
    expect(await statusOf(c.id)).toBe("REQUIERE_REVISION_PROFESIONAL");
    const ap = await requestContentApproval(a, c.id);
    expect(ap.level).toBe("OBLIGATORIA");
    await expect(decideApproval(a, ap.id, { decision: "APROBADA" })).rejects.toThrow(/revisión profesional/);
    await expect(decideApproval(a, ap.id, { decision: "RECHAZADA" })).rejects.toThrow(/motivo/);
    await decideApproval(a, ap.id, { decision: "RECHAZADA", note: "Falta validar la afirmación nutricional" });
    expect(await statusOf(c.id)).toBe("REQUIERE_REVISION_PROFESIONAL");
    const ap2 = await requestContentApproval(a, c.id);
    await decideApproval(a, ap2.id, { decision: "APROBADA", note: "Revisó la Dra. Pérez (nutrióloga)" });
    expect(await statusOf(c.id)).toBe("APROBADO");
  });

  it("no se puede aprobar sin pasar por Aprobaciones (atajo cerrado)", async () => {
    const c = await mk("power-flag-elite");
    await expect(setContentStatus(await admin(), c.id, "APROBADO")).rejects.toThrow(/Aprobaciones/);
  });

  it("editar un contenido invalida la aprobación y regresa a borrador lo programado", async () => {
    const a = await admin();
    const c = await mk("power-flag-elite");
    const ap = await requestContentApproval(a, c.id);
    await decideApproval(a, ap.id, { decision: "APROBADA" });
    const entry = await createCalendarEntry(a, { clientId: c.clientId, platform: "INSTAGRAM", scheduledAt: WHEN, contentItemId: c.id });
    expect(entry.status).toBe("PROGRAMADO");
    await updateContent(a, c.id, { title: c.title, body: "Texto MODIFICADO después de aprobar" });
    expect(await statusOf(c.id)).toBe("BORRADOR");
    const rows = await listApprovals(a, { clientId: c.clientId });
    expect(rows.find((r) => r.id === ap.id)!.status).toBe("INVALIDADA");
    const after = await withTenant(a.tenant, (tx) => tx.contentCalendar.findUniqueOrThrow({ where: { id: entry.id } }));
    expect(after.status).toBe("PLANEADO");
    await expect(setCalendarStatus(a, entry.id, "PROGRAMADO")).rejects.toThrow(/aprobación vigente/);
  });

  it("si el texto cambia por fuera del servicio, la huella lo detecta al decidir", async () => {
    const a = await admin();
    const c = await mk("power-flag-elite");
    const ap = await requestContentApproval(a, c.id);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
      await tx.contentItem.update({ where: { id: c.id }, data: { body: "Cambiado a escondidas" } });
    });
    await expect(decideApproval(a, ap.id, { decision: "APROBADA" })).rejects.toThrow(/cambió/);
    expect(await statusOf(c.id)).not.toBe("APROBADO");
    expect((await listApprovals(a, { clientId: c.clientId })).find((r) => r.id === ap.id)!.status).toBe("INVALIDADA");
  });

  it("aislamiento: un usuario sin acceso al cliente no ve ni solicita sus aprobaciones", async () => {
    const a = await admin();
    const c = await mk("power-flag-elite");
    const ap = await requestContentApproval(a, c.id);
    const other = actorFor("COMMUNITY", [await clientId("balanc")], await adminUserId());
    expect(await listApprovals(other)).toHaveLength(0);
    await expect(requestContentApproval(other, c.id)).rejects.toBeInstanceOf(NotFoundError);
    void ap;
  });
});

describe("calendario editorial", () => {
  it("una pieza sin aprobar queda PLANEADA; solo con aprobación vigente se programa", async () => {
    const a = await admin();
    const c = await mk("power-flag-elite");
    const e = await createCalendarEntry(a, { clientId: c.clientId, platform: "TIKTOK", scheduledAt: WHEN, contentItemId: c.id });
    expect(e.status).toBe("PLANEADO");
    await expect(setCalendarStatus(a, e.id, "PROGRAMADO")).rejects.toThrow(/aprobación vigente/);
    await decideApproval(a, (await requestContentApproval(a, c.id)).id, { decision: "APROBADA" });
    await setCalendarStatus(a, e.id, "PROGRAMADO");
    await setCalendarStatus(a, e.id, "PUBLICADO");
    await expect(setCalendarStatus(a, e.id, "PLANEADO")).rejects.toThrow(/No se puede pasar/);
  });

  it("ideas sin contenido exigen título; el contenido debe ser del mismo cliente", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite");
    await expect(createCalendarEntry(a, { clientId: pf, platform: "INSTAGRAM", scheduledAt: WHEN })).rejects.toThrow(/título/);
    const idea = await createCalendarEntry(a, { clientId: pf, platform: "INSTAGRAM", scheduledAt: WHEN, title: "Idea: resumen de la jornada" });
    expect(idea.status).toBe("PLANEADO");
    const foreign = await mk("revolution-detailing-monterrey");
    await expect(createCalendarEntry(a, { clientId: pf, platform: "INSTAGRAM", scheduledAt: WHEN, contentItemId: foreign.id })).rejects.toThrow(/no pertenece/);
  });

  it("lista por mes y respeta el aislamiento por cliente", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite");
    await createCalendarEntry(a, { clientId: pf, platform: "FACEBOOK", scheduledAt: WHEN, title: "Entrada de diciembre" });
    await createCalendarEntry(a, { clientId: pf, platform: "FACEBOOK", scheduledAt: "2027-01-10T10:00:00-06:00", title: "Entrada de enero" });
    expect((await listCalendar(a, { month: "2026-12" })).map((e) => e.title)).toEqual(["Entrada de diciembre"]);
    const other = actorFor("COMMUNITY", [await clientId("balanc")], await adminUserId());
    expect(await listCalendar(other, { month: "2026-12" })).toHaveLength(0);
    await expect(createCalendarEntry(other, { clientId: pf, platform: "FACEBOOK", scheduledAt: WHEN, title: "No debería" })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("dashboard", () => {
  it("cuenta aprobaciones pendientes, contenidos en producción y publicaciones programadas por cliente", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite");
    const row = async () => (await dashboardCards(a, { clientId: pf }))[0]!;
    const c = await mk("power-flag-elite");
    expect(await row()).toMatchObject({ contentInProduction: 1, pendingApprovals: 0, scheduledPosts: 0 });
    const ap = await requestContentApproval(a, c.id);
    expect(await row()).toMatchObject({ pendingApprovals: 1 });
    await decideApproval(a, ap.id, { decision: "APROBADA" });
    await createCalendarEntry(a, { clientId: pf, platform: "INSTAGRAM", scheduledAt: "2999-01-01T10:00:00-06:00", contentItemId: c.id });
    expect(await row()).toMatchObject({ contentInProduction: 0, pendingApprovals: 0, scheduledPosts: 1 });
  });
});

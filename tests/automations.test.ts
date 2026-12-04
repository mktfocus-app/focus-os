import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { withTenant } from "@/server/db/tenant";
import { createContentItem } from "@/server/modules/content/service";
import { decideApproval, requestContentApproval } from "@/server/modules/approvals/service";
import { createRule, createRuleFromTemplate, deleteRule, listExecutions, listRules, pauseAutomations, setRuleActive } from "@/server/modules/automations/service";
import { RATE_LIMIT_PER_HOUR, emitEvent, runScheduledChecks } from "@/server/modules/automations/engine";
import { TEMPLATES, matchesCondition, render } from "@/server/modules/automations/definitions";
import { listMyNotifications, markAllNotificationsRead, markNotificationRead, unreadCount } from "@/server/modules/notifications/service";
import { createTask } from "@/server/modules/tasks/service";
import { DomainError, ForbiddenError } from "@/server/auth/actor";
import { actorFor, adminUserId, clientId } from "./helpers";

const admin = async () => actorFor("ADMIN", [], await adminUserId());
async function cleanup() {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.automationExecution.deleteMany({}); await tx.automationRule.deleteMany({});
    await tx.notification.deleteMany({ where: { OR: [{ title: { not: "" } }] } });
    await tx.contentCalendar.deleteMany({}); await tx.approval.deleteMany({});
    await tx.contentItem.deleteMany({ where: { title: { startsWith: "TEST" } } });
    await tx.task.deleteMany({});
    await tx.user.deleteMany({ where: { email: { startsWith: "test-auto-" } } });
    await tx.systemSetting.deleteMany({});
    await tx.activityLog.deleteMany({ where: { action: { not: { startsWith: "auth." } } } });
  });
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

let n = 0;
async function mkUser(roleKey: string, clientIds: string[]) {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
  const u = await prisma.user.create({ data: { email: `test-auto-${Date.now()}-${n++}@t.test`, name: `Test ${roleKey}`, passwordHash: "x", roleId: role.id } });
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    for (const c of clientIds) await tx.userClientAccess.create({ data: { userId: u.id, clientId: c } });
  });
  return u.id;
}
const tpl = async (key: string, clientId?: string) => createRuleFromTemplate(await admin(), key, clientId);
const tasks = () => prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.is_admin','on',true)`; return tx.task.findMany({ orderBy: { createdAt: "asc" }, include: { department: true } }); });
const execs = async () => listExecutions(await admin(), { limit: 100 });
const mk = async (slug: string, kind = "COPY", agentKey?: string) => createContentItem(await admin(), { clientId: await clientId(slug), kind, title: `TEST ${kind}`, body: "Texto" }, { agentKey });

describe("definiciones", () => {
  it("las plantillas se sustituyen y las condiciones filtran", () => {
    expect(render("Hola {{cliente}} — {{titulo}} {{nada}}!", { cliente: "ACME", titulo: "Reel" })).toBe("Hola ACME — Reel !");
    expect(matchesCondition(undefined, {})).toBe(true);
    expect(matchesCondition({ levels: ["REVISION"] }, { nivel: "AUTOMATICO" })).toBe(false);
    expect(matchesCondition({ levels: ["REVISION"], kinds: ["COPY"] }, { nivel: "REVISION", tipo: "COPY" })).toBe(true);
    expect(matchesCondition({ agents: ["creativo"] }, {})).toBe(false);
  });
  it("las 7 plantillas son válidas y se pueden crear", async () => {
    const a = await admin();
    for (const t of TEMPLATES) await createRuleFromTemplate(a, t.key);
    expect(await listRules(a)).toHaveLength(TEMPLATES.length);
  });
});

describe("reglas y permisos", () => {
  it("solo quien tiene automations:write crea reglas; las incoherentes se rechazan", async () => {
    const community = actorFor("COMMUNITY", [await clientId("balanc")], await adminUserId());
    await expect(createRuleFromTemplate(community, "aviso_rechazo")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listRules(community)).rejects.toBeInstanceOf(ForbiddenError);
    const a = await admin();
    await expect(createRule(a, { name: "Incoherente", event: "approval.approved", action: { type: "notify", target: "assignee", title: "Hola" } })).rejects.toThrow(/solo existe en el evento/);
    await expect(createRule(a, { name: "Rol falso", event: "task.overdue", action: { type: "notify", target: "role", role: "NO_EXISTE", title: "Hola" } })).rejects.toBeInstanceOf(DomainError);
    // No existe una acción para publicar, gastar ni enviar mensajes externos
    await expect(createRule(a, { name: "Publicar", event: "approval.approved", action: { type: "publish_post" } })).rejects.toThrow();
  });
});

describe("motor", () => {
  it("al aprobar un contenido crea la tarea de programación (una sola vez) y registra la ejecución", async () => {
    const a = await admin();
    await tpl("tarea_al_aprobar");
    const c = await mk("power-flag-elite");
    const ap = await requestContentApproval(a, c.id);
    expect(await tasks()).toHaveLength(0);
    await decideApproval(a, ap.id, { decision: "APROBADA" });
    const t = await tasks();
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ title: "Programar en el calendario: TEST COPY", clientId: c.clientId });
    expect(t[0]!.department?.key).toBe("COMMUNITY");
    expect(t[0]!.description).toMatch(/Creada por la automatización/);
    const ex = await execs();
    expect(ex).toHaveLength(1);
    expect(ex[0]).toMatchObject({ status: "EXITOSA" });
    expect(ex[0]!.logs[0]!.message).toMatch(/Tarea T-\d+ creada/);
    // el mismo evento otra vez no duplica
    await emitEvent({ type: "approval.approved", clientId: c.clientId, eventId: `approval.approved:${ap.id}`, data: { titulo: "x", nivel: "REVISION" } });
    expect(await tasks()).toHaveLength(1); expect(await execs()).toHaveLength(1);
  });

  it("respeta la condición (los contenidos internos no disparan) y el alcance por cliente", async () => {
    const a = await admin();
    await tpl("tarea_al_aprobar", await clientId("balanc")); // solo BalanC
    const brief = await mk("power-flag-elite", "BRIEF_VIDEO");
    await requestContentApproval(a, brief.id); // nivel AUTOMATICO: no cumple la condición
    const copy = await mk("power-flag-elite", "COPY");
    await decideApproval(a, (await requestContentApproval(a, copy.id)).id, { decision: "APROBADA" }); // cumple, pero es de otro cliente
    expect(await tasks()).toHaveLength(0);
    expect(await execs()).toHaveLength(0);
  });

  it("avisa solo a quien tiene acceso al cliente y respeta rol y pausa por regla", async () => {
    const pf = await clientId("power-flag-elite");
    const withAccess = await mkUser("COMMUNITY", [pf]);
    const withoutAccess = await mkUser("COMMUNITY", [await clientId("balanc")]);
    await tpl("aviso_publicacion_proxima");
    await emitEvent({ type: "calendar.due_soon", clientId: pf, eventId: "e1", data: { cliente: "PF", titulo: "Reel", plataforma: "INSTAGRAM", fecha: "hoy" } });
    const mine = await prisma.notification.findMany({ where: { userId: { in: [withAccess, withoutAccess] } } });
    expect(mine.map((x) => x.userId)).toEqual([withAccess]);
    expect(mine[0]).toMatchObject({ title: "Publicación próxima: Reel", href: "/calendario" });
    // pausar la regla
    const [rule] = await listRules(await admin());
    await setRuleActive(await admin(), rule!.id, false);
    await emitEvent({ type: "calendar.due_soon", clientId: pf, eventId: "e2", data: { titulo: "Otro" } });
    expect(await prisma.notification.count({ where: { userId: withAccess } })).toBe(1);
    await deleteRule(await admin(), rule!.id);
    expect(await listRules(await admin())).toHaveLength(0);
  });

  it("un fallo de la automatización queda registrado y NO rompe la operación que lo originó", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite");
    const stranger = await mkUser("COMMUNITY", [await clientId("balanc")]); // sin acceso a Power Flag
    await tpl("tarea_al_rechazar");
    const c = await mk("power-flag-elite");
    const requester = actorFor("COMMUNITY", [pf], stranger);
    const ap = await requestContentApproval(requester, c.id);
    await decideApproval(a, ap.id, { decision: "RECHAZADA", note: "Falta el logo" }); // no lanza
    const ex = await execs();
    expect(ex[0]).toMatchObject({ status: "FALLIDA" });
    expect(ex[0]!.logs[0]!.message).toMatch(/no tiene acceso a este cliente/);
    expect(await tasks()).toHaveLength(0);
    expect((await listRules(a))[0]!.last24h.failed).toBe(1);
  });

  it("la pausa global detiene todo y reanudar vuelve a activarlo", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite");
    await tpl("aviso_aprobacion_pendiente");
    await pauseAutomations(a, true);
    expect((await emitEvent({ type: "approval.requested", clientId: pf, eventId: "p1", data: { titulo: "x" } })).executed).toBe(0);
    await pauseAutomations(a, false);
    expect((await emitEvent({ type: "approval.requested", clientId: pf, eventId: "p2", data: { titulo: "x" } })).executed).toBe(1);
  });

  it("tope por hora: una regla descontrolada se detiene", async () => {
    const pf = await clientId("power-flag-elite");
    await tpl("aviso_aprobacion_pendiente");
    for (let i = 0; i < RATE_LIMIT_PER_HOUR + 3; i++) await emitEvent({ type: "approval.requested", clientId: pf, eventId: `r${i}`, data: { titulo: "x" } });
    const ex = await execs();
    expect(ex.filter((e) => e.status === "EXITOSA")).toHaveLength(RATE_LIMIT_PER_HOUR);
    expect(ex.filter((e) => e.status === "OMITIDA")).toHaveLength(3);
  });

  it("solo los contenidos de agentes disparan «aviso de contenido de agente»", async () => {
    await tpl("aviso_contenido_de_agente");
    await mk("power-flag-elite", "COPY"); // manual
    expect(await execs()).toHaveLength(0);
    await mk("power-flag-elite", "GUION", "creativo");
    const ex = await execs();
    expect(ex).toHaveLength(1);
    expect((await listMyNotifications(await admin()))[0]!.title).toBe("Nuevo contenido del agente creativo");
  });
});

describe("revisión programada", () => {
  it("avisa de tareas atrasadas y publicaciones próximas, una sola vez", async () => {
    const a = await admin();
    const pf = await clientId("power-flag-elite");
    const assignee = await mkUser("COMMUNITY", [pf]);
    await tpl("aviso_tarea_atrasada"); await tpl("aviso_publicacion_proxima");
    await createTask(a, { clientId: pf, assigneeId: assignee, title: "TEST tarea vencida", priority: "MEDIA", dueDate: "2020-01-01" });
    await createTask(a, { clientId: pf, title: "TEST sin responsable", priority: "MEDIA", dueDate: "2020-01-01" });
    await createTask(a, { clientId: pf, assigneeId: assignee, title: "TEST futura", priority: "MEDIA", dueDate: "2999-01-01" });
    const entry = await withTenant(a.tenant, (tx) => tx.contentCalendar.create({ data: { clientId: pf, platform: "INSTAGRAM", scheduledAt: new Date(Date.now() + 2 * 3600_000), status: "PROGRAMADO", title: "Reel de mañana" } }));
    const first = await runScheduledChecks();
    expect(first).toMatchObject({ overdue: 2, dueSoon: 1 });
    // la persona asignada (de Community, con acceso) recibe su aviso de tarea y el de la publicación próxima; la tarea sin responsable no avisa a nadie
    expect((await listMyNotifications({ ...(await admin()), userId: assignee })).map((x) => x.title).sort()).toEqual(["Publicación próxima: Reel de mañana", "Tarea atrasada: TEST tarea vencida"]);
    const execCount = (await execs()).length;
    expect(execCount).toBeGreaterThanOrEqual(3);
    await runScheduledChecks(); // segunda revisión: no repite
    expect((await execs()).length).toBe(execCount);
    void entry;
  });

  it("sin reglas activas no consulta nada", async () => {
    expect(await runScheduledChecks()).toMatchObject({ overdue: 0, dueSoon: 0, executed: 0 });
  });
});

describe("notificaciones personales", () => {
  it("cada usuario solo lee y marca las suyas", async () => {
    const pf = await clientId("power-flag-elite");
    const u1 = await mkUser("COMMUNITY", [pf]), u2 = await mkUser("COMMUNITY", [pf]);
    await prisma.notification.createMany({ data: [{ userId: u1, title: "Para u1 A" }, { userId: u1, title: "Para u1 B" }, { userId: u2, title: "Para u2" }] });
    const a1 = { ...(await admin()), userId: u1 }, a2 = { ...(await admin()), userId: u2 };
    expect(await unreadCount(a1)).toBe(2);
    const [first] = await listMyNotifications(a1);
    await markNotificationRead(a2, first!.id); // u2 no puede marcar la de u1
    expect(await unreadCount(a1)).toBe(2);
    await markNotificationRead(a1, first!.id);
    expect(await unreadCount(a1)).toBe(1);
    await markAllNotificationsRead(a1);
    expect(await unreadCount(a1)).toBe(0);
    expect(await unreadCount(a2)).toBe(1);
  });
});

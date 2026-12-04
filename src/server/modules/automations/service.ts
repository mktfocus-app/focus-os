import { z } from "zod";
import { withTenant } from "../../db/tenant";
import { ROLES } from "../../auth/permissions";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { AUTOMATION_EVENTS, TEMPLATES, actionSchema, conditionSchema, type Action, type AutomationEventType } from "./definitions";
import { isAutomationsPaused, runScheduledChecks, setAutomationsPaused } from "./engine";

const ruleInput = z.object({
  name: z.string().trim().min(3, "Escribe un nombre (mínimo 3 caracteres)").max(120),
  description: z.string().trim().max(500).optional(),
  event: z.enum(AUTOMATION_EVENTS),
  clientId: z.uuid().nullish().or(z.literal("")),
  condition: conditionSchema.optional(),
  action: actionSchema,
});

/** Coherencia entre evento y acción: no tiene sentido «avisar al responsable» de un contenido, por ejemplo. */
function checkCoherence(event: AutomationEventType, action: Action) {
  const uses = (t: string) => (action.type === "notify" && action.target === t) || (action.type === "create_task" && action.assignee === t);
  if (uses("assignee") && event !== "task.overdue") throw new DomainError("«Responsable de la tarea» solo existe en el evento «Una tarea se atrasa».");
  if (uses("requester") && !["approval.requested", "approval.approved", "approval.rejected", "content.created"].includes(event)) throw new DomainError("«Quien lo solicitó» solo existe en eventos de aprobaciones y contenidos.");
  if (action.type === "notify" && action.target === "role" && !(action.role && action.role in ROLES)) throw new DomainError("Elige un rol válido para el aviso.");
}

const cleanCondition = (c: z.infer<typeof conditionSchema> | undefined) => {
  if (!c) return undefined;
  const out = Object.fromEntries(Object.entries(c).filter(([, v]) => Array.isArray(v) && v.length));
  return Object.keys(out).length ? out : undefined;
};

export async function createRule(actor: Actor, raw: unknown) {
  assertCan(actor, "automations:write");
  const i = ruleInput.parse(raw);
  checkCoherence(i.event, i.action);
  return withTenant(actor.tenant, async (tx) => {
    if (i.clientId && !(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
    const rule = await tx.automationRule.create({
      data: { name: i.name, description: i.description || null, event: i.event, clientId: i.clientId || null, condition: cleanCondition(i.condition), action: i.action, createdById: actor.userId },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: rule.clientId, action: "automation.created", entityType: "automation_rule", entityId: rule.id, metadata: { event: i.event, action: i.action.type }, ip: actor.ip });
    return rule;
  });
}

export async function createRuleFromTemplate(actor: Actor, key: string, clientId?: string | null) {
  const t = TEMPLATES.find((x) => x.key === key);
  if (!t) throw new NotFoundError("Plantilla no encontrada.");
  return createRule(actor, { name: t.name, description: t.description, event: t.event, condition: t.condition, action: t.action, clientId: clientId || null });
}

export async function setRuleActive(actor: Actor, id: string, isActive: boolean) {
  assertCan(actor, "automations:write");
  return withTenant(actor.tenant, async (tx) => {
    const r = await tx.automationRule.findUnique({ where: { id } });
    if (!r) throw new NotFoundError("Automatización no encontrada.");
    await tx.automationRule.update({ where: { id }, data: { isActive } });
    await recordActivity(tx, { actorId: actor.userId, clientId: r.clientId, action: isActive ? "automation.enabled" : "automation.paused", entityType: "automation_rule", entityId: id, ip: actor.ip });
  });
}

export async function deleteRule(actor: Actor, id: string) {
  assertCan(actor, "automations:write");
  return withTenant(actor.tenant, async (tx) => {
    const r = await tx.automationRule.findUnique({ where: { id } });
    if (!r) throw new NotFoundError("Automatización no encontrada.");
    await tx.automationRule.delete({ where: { id } });
    await recordActivity(tx, { actorId: actor.userId, clientId: r.clientId, action: "automation.deleted", entityType: "automation_rule", entityId: id, metadata: { name: r.name }, ip: actor.ip });
  });
}

export async function listRules(actor: Actor) {
  assertCan(actor, "automations:read");
  const since = new Date(Date.now() - 86400000);
  return withTenant(actor.tenant, async (tx) => {
    const [rules, recent] = await Promise.all([
      tx.automationRule.findMany({ include: { client: { select: { tradeName: true } } }, orderBy: { createdAt: "desc" } }),
      tx.automationExecution.groupBy({ by: ["ruleId", "status"], where: { createdAt: { gte: since } }, _count: true }),
    ]);
    return rules.map((r) => ({
      ...r,
      last24h: {
        ok: recent.filter((x) => x.ruleId === r.id && x.status === "EXITOSA").reduce((n, x) => n + x._count, 0),
        failed: recent.filter((x) => x.ruleId === r.id && x.status === "FALLIDA").reduce((n, x) => n + x._count, 0),
        skipped: recent.filter((x) => x.ruleId === r.id && x.status === "OMITIDA").reduce((n, x) => n + x._count, 0),
      },
    }));
  });
}

export async function listExecutions(actor: Actor, f: { ruleId?: string; limit?: number } = {}) {
  assertCan(actor, "automations:read");
  return withTenant(actor.tenant, (tx) =>
    tx.automationExecution.findMany({
      where: f.ruleId ? { ruleId: f.ruleId } : {},
      include: { rule: { select: { name: true } }, logs: { orderBy: { createdAt: "asc" }, take: 3 } },
      orderBy: { createdAt: "desc" }, take: Math.min(f.limit ?? 30, 100),
    }),
  );
}

export async function automationsState(actor: Actor) {
  assertCan(actor, "automations:read");
  return { paused: await isAutomationsPaused() };
}
export async function pauseAutomations(actor: Actor, paused: boolean) {
  assertCan(actor, "automations:write");
  await setAutomationsPaused(paused, actor.userId);
  await recordActivity(null, { actorId: actor.userId, action: paused ? "automation.global_paused" : "automation.global_resumed", ip: actor.ip });
}
/** Ejecuta ya la revisión programada (tareas atrasadas y publicaciones próximas). */
export async function runChecksNow(actor: Actor) {
  assertCan(actor, "automations:write");
  return runScheduledChecks();
}

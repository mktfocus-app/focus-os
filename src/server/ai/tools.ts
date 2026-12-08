import { z } from "zod";
import { prisma } from "../db/client";
import type { Actor } from "../auth/actor";
import { assertCan } from "../auth/actor";
import { createTask, listTasks } from "../modules/tasks/service";
import { listProjects } from "../modules/projects/service";
import { CONTENT_KINDS, createContentItem, listContent } from "../modules/content/service";
import { createKbEntry, pendingValidation } from "../modules/kb/service";
import { PLATFORMS, createCalendarEntry, listCalendar } from "../modules/calendar/service";
import { SOCIAL_PLATFORMS, createSocialAccount, listSocialAccounts } from "../modules/social/service";
import { listAssets } from "../modules/library/service";
import { dashboardCards } from "../modules/dashboard/service";
import { CATEGORIES } from "../modules/kb/schemas";
import type { LlmTool } from "./llm";
import type { AgentKey } from "./agents";
import { AGENTS } from "./agents";

/**
 * Contexto de una ejecución. `clientId` lo fija el orquestador y NUNCA proviene del modelo:
 * aunque el modelo intente pasar otro cliente, se ignora. Cada herramienta usa los servicios de dominio con el Actor real
 * (permisos + RLS), así que un agente jamás puede hacer más que el usuario que lo lanzó.
 */
export type ToolContext = { actor: Actor; clientId: string | null; runId: string; agentKey: AgentKey };

type ToolDef = {
  spec: LlmTool;
  needsClient: boolean;
  run: (ctx: ToolContext, input: unknown) => Promise<unknown>;
};

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const need = (ctx: ToolContext) => {
  if (!ctx.clientId) throw new Error("Esta herramienta requiere un cliente seleccionado.");
  return ctx.clientId;
};

export const TOOLS: Record<string, ToolDef> = {
  list_tasks: {
    needsClient: false,
    spec: {
      name: "list_tasks",
      description: "Lista tareas del cliente actual (o de todos los clientes autorizados si no hay cliente). Incluye estado, prioridad, responsable, fecha límite y si está atrasada.",
      input_schema: { type: "object", properties: { only_open: { type: "boolean", description: "Solo tareas no completadas (por defecto true)" }, only_overdue: { type: "boolean" } }, additionalProperties: false },
    },
    async run(ctx, input) {
      const i = z.object({ only_open: z.boolean().default(true), only_overdue: z.boolean().default(false) }).parse(input ?? {});
      const tasks = await listTasks(ctx.actor, { clientId: ctx.clientId ?? undefined });
      const now = Date.now();
      return tasks
        .filter((t) => (!i.only_open || t.status !== "COMPLETADA") && (!i.only_overdue || (t.dueDate && t.dueDate.getTime() < now && t.status !== "COMPLETADA")))
        .slice(0, 60)
        .map((t) => ({ id: t.id, cliente: t.client.tradeName, titulo: t.title, estado: t.status, prioridad: t.priority, responsable: t.assignee?.name ?? null, vence: iso(t.dueDate), atrasada: !!t.dueDate && t.dueDate.getTime() < now && t.status !== "COMPLETADA" }));
    },
  },
  list_projects: {
    needsClient: true,
    spec: { name: "list_projects", description: "Lista los proyectos del cliente actual.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    async run(ctx) {
      const ps = await listProjects(ctx.actor, { clientId: need(ctx) });
      return ps.map((p) => ({ id: p.id, nombre: p.name, estado: p.status, vence: iso(p.dueDate), tareas: p._count.tasks }));
    },
  },
  list_content: {
    needsClient: false,
    spec: {
      name: "list_content",
      description: "Lista contenidos ya generados para el cliente actual (guiones, copys, parrillas, briefs). Úsala para evitar repetir ideas.",
      input_schema: { type: "object", properties: { kind: { type: "string", enum: [...CONTENT_KINDS] } }, additionalProperties: false },
    },
    async run(ctx, input) {
      const i = z.object({ kind: z.enum(CONTENT_KINDS).optional() }).parse(input ?? {});
      const items = await listContent(ctx.actor, { clientId: ctx.clientId ?? undefined, kind: i.kind });
      return items.slice(0, 40).map((c) => ({ id: c.id, tipo: c.kind, titulo: c.title, estado: c.status, fecha: iso(c.createdAt) }));
    },
  },
  save_content: {
    needsClient: true,
    spec: {
      name: "save_content",
      description: "Guarda un entregable (guion, copy, parrilla, brief, análisis o propuesta) como borrador en el expediente del cliente actual. Es la forma de entregar trabajo. En clientes del sector salud queda marcado para revisión profesional.",
      input_schema: {
        type: "object",
        properties: {
          kind: { type: "string", enum: [...CONTENT_KINDS] },
          title: { type: "string", description: "Título breve y descriptivo" },
          body: { type: "string", description: "Contenido completo en texto (Markdown permitido)" },
          project_id: { type: "string", description: "Opcional: id de un proyecto del cliente (obtenido con list_projects)" },
        },
        required: ["kind", "title", "body"], additionalProperties: false,
      },
    },
    async run(ctx, input) {
      const i = z.object({ kind: z.enum(CONTENT_KINDS), title: z.string(), body: z.string(), project_id: z.string().optional() }).parse(input);
      const item = await createContentItem(ctx.actor, { clientId: need(ctx), projectId: i.project_id || null, kind: i.kind, title: i.title, body: i.body }, { agentKey: ctx.agentKey, runId: ctx.runId });
      return { id: item.id, estado: item.status, nota: item.status === "REQUIERE_REVISION_PROFESIONAL" ? "Guardado; requiere revisión profesional antes de usarse." : "Guardado como borrador." };
    },
  },
  create_task: {
    needsClient: true,
    spec: {
      name: "create_task",
      description: "Crea una tarea de seguimiento para el cliente actual (acción interna de nivel automático).",
      input_schema: {
        type: "object",
        properties: {
          title: { type: "string" }, description: { type: "string" },
          priority: { type: "string", enum: ["BAJA", "MEDIA", "ALTA", "URGENTE"] },
          due_date: { type: "string", description: "Fecha límite AAAA-MM-DD (opcional)" },
        },
        required: ["title"], additionalProperties: false,
      },
    },
    async run(ctx, input) {
      const i = z.object({ title: z.string(), description: z.string().optional(), priority: z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]).default("MEDIA"), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(input);
      const dept = await prisma.department.findUnique({ where: { key: AGENTS[ctx.agentKey].department } });
      const t = await createTask(ctx.actor, { clientId: need(ctx), departmentId: dept?.id ?? null, title: i.title, description: i.description ?? "", priority: i.priority, dueDate: i.due_date ?? "" });
      return { id: t.id, numero: t.number, estado: t.status };
    },
  },
  list_pending_validation: {
    needsClient: true,
    spec: { name: "list_pending_validation", description: "Lista los datos del expediente que están pendientes de validación (con o sin valor).", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    async run(ctx) {
      const rows = await pendingValidation(ctx.actor, need(ctx));
      return rows.map((r) => ({ id: r.id, categoria: r.category, campo: r.field, valor: r.value, sensible: r.isSensitive, nota: r.validationNote }));
    },
  },
  propose_kb_update: {
    needsClient: true,
    spec: {
      name: "propose_kb_update",
      description: "Propone un dato nuevo o una actualización para la base de conocimiento del cliente. SIEMPRE queda como PENDIENTE DE APROBACIÓN: un humano decide si es oficial. Nunca presentes lo propuesto como confirmado.",
      input_schema: {
        type: "object",
        properties: {
          category: { type: "string", enum: [...CATEGORIES] },
          field: { type: "string" }, value: { type: "string" },
          source: { type: "string", description: "De dónde proviene el dato (persona, documento, URL)" },
          source_url: { type: "string" },
          replaces_entry_id: { type: "string", description: "Opcional: id de un dato existente que esta propuesta actualizaría" },
          is_sensitive: { type: "boolean", description: "true si es precio, promoción, tarifa o dato comercial sensible" },
        },
        required: ["category", "field", "value", "source"], additionalProperties: false,
      },
    },
    async run(ctx, input) {
      assertCan(ctx.actor, "kb:write");
      const i = z.object({ category: z.enum(CATEGORIES), field: z.string(), value: z.string(), source: z.string(), source_url: z.string().optional(), replaces_entry_id: z.string().optional(), is_sensitive: z.boolean().default(false) }).parse(input);
      const e = await createKbEntry(ctx.actor, need(ctx), { category: i.category, field: i.field, value: i.value, sourceUrl: i.source_url?.startsWith("http") ? i.source_url : "", isSensitive: i.is_sensitive },
        { forcePending: true, source: `Propuesta de ${AGENTS[ctx.agentKey].name}: ${i.source}`.slice(0, 300), supersedesId: i.replaces_entry_id, note: "Propuesta de agente: requiere validación humana." });
      return { id: e.id, estado: e.status, nota: "Registrado como PENDIENTE DE APROBACIÓN." };
    },
  },
  list_calendar: {
    needsClient: false,
    spec: {
      name: "list_calendar",
      description: "Lista las entradas del calendario editorial de un mes (cliente actual, o todos los autorizados si no hay cliente). Úsala antes de proponer una parrilla para no duplicar ni empalmar publicaciones.",
      input_schema: { type: "object", properties: { month: { type: "string", description: "Mes AAAA-MM (por defecto, el mes actual)" } }, additionalProperties: false },
    },
    async run(ctx, input) {
      const i = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }).parse(input ?? {});
      const month = i.month ?? new Date().toISOString().slice(0, 7);
      const rows = await listCalendar(ctx.actor, { clientId: ctx.clientId ?? undefined, month });
      return rows.slice(0, 80).map((e) => ({ id: e.id, cliente: e.client.tradeName, plataforma: e.platform, fecha: e.scheduledAt.toISOString(), titulo: e.title ?? e.contentItem?.title ?? null, estado: e.status }));
    },
  },
  propose_calendar_entry: {
    needsClient: true,
    spec: {
      name: "propose_calendar_entry",
      description: "Propone una entrada en el calendario editorial del cliente actual. SIEMPRE queda como PLANEADA: un humano debe aprobar el contenido y programarla. No publica nada. Puedes ligar un contenido ya guardado (content_id, obtenido con list_content) o dar solo un título de idea.",
      input_schema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Título breve de la idea o pieza (obligatorio si no das content_id)" },
          platform: { type: "string", enum: [...PLATFORMS] },
          scheduled_at: { type: "string", description: "Fecha y hora propuestas, hora de Monterrey, formato AAAA-MM-DDTHH:MM" },
          content_id: { type: "string", description: "Opcional: id de un contenido del cliente (list_content)" },
          notes: { type: "string", description: "Opcional: objetivo, formato o aclaraciones" },
        },
        required: ["platform", "scheduled_at"], additionalProperties: false,
      },
    },
    async run(ctx, input) {
      const i = z.object({
        title: z.string().optional(), platform: z.enum(PLATFORMS), scheduled_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Usa el formato AAAA-MM-DDTHH:MM"),
        content_id: z.string().optional(), notes: z.string().optional(),
      }).parse(input);
      const e = await createCalendarEntry(ctx.actor, {
        clientId: need(ctx), platform: i.platform, scheduledAt: `${i.scheduled_at}:00-06:00`, title: i.title, contentItemId: i.content_id || null,
        notes: `Propuesto por ${AGENTS[ctx.agentKey].name}${i.notes ? `. ${i.notes}` : ""}`.slice(0, 2000),
      }, { forcePlanned: true });
      return { id: e.id, estado: e.status, nota: "Quedó PLANEADA. Un humano debe aprobar el contenido y programarla." };
    },
  },
  list_library: {
    needsClient: true,
    spec: { name: "list_library", description: "Lista los archivos y enlaces de la biblioteca digital del cliente actual (logos, imágenes, documentos, videos): nombre, tipo, descripción, versión y enlace. Solo metadatos: no puedes abrir ni leer el contenido de los archivos. Úsala para saber qué material de marca existe antes de escribir un brief o un guion.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    async run(ctx) {
      const rows = await listAssets(ctx.actor, { clientId: need(ctx) });
      return rows.slice(0, 80).map((a) => ({ id: a.id, nombre: a.name, tipo: a.kind, descripcion: a.description, marca: a.brand?.name ?? null, version: a.version, enlace: a.storagePath === "link" ? a.url : null }));
    },
  },
  list_social_accounts: {
    needsClient: true,
    spec: { name: "list_social_accounts", description: "Lista las cuentas sociales ya registradas del cliente actual (confirmadas, pendientes y rechazadas). Úsala antes de proponer una nueva para no duplicar.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    async run(ctx) {
      const rows = await listSocialAccounts(ctx.actor, { clientId: need(ctx) });
      return rows.map((a) => ({ id: a.id, plataforma: a.platform, usuario: a.handle, enlace: a.url, etiqueta: a.label, marca: a.brand?.name ?? null, estado: a.status }));
    },
  },
  propose_social_account: {
    needsClient: true,
    spec: {
      name: "propose_social_account",
      description: "Propone una cuenta de red social del cliente actual encontrada en internet. SIEMPRE queda PENDIENTE: un humano decide si es la cuenta oficial. Un cliente puede tener varias cuentas (por sucursal, marca o red). No propongas cuentas que no hayas visto en una página oficial o enlazada desde ella.",
      input_schema: {
        type: "object",
        properties: {
          platform: { type: "string", enum: [...SOCIAL_PLATFORMS] },
          handle: { type: "string", description: "Usuario de la cuenta, sin @" },
          url: { type: "string", description: "Enlace directo a la cuenta" },
          label: { type: "string", description: "Opcional: a qué corresponde (p. ej. 'Sucursal Saltillo', 'Cuenta principal')" },
          source: { type: "string", description: "Dónde la viste (sitio oficial, enlace en otra red, directorio…)" },
          source_url: { type: "string", description: "URL de la página donde la encontraste" },
          notes: { type: "string", description: "Opcional: dudas o señales de que sea (o no) la cuenta oficial" },
        },
        required: ["platform", "handle", "url", "source"], additionalProperties: false,
      },
    },
    async run(ctx, input) {
      const i = z.object({ platform: z.enum(SOCIAL_PLATFORMS), handle: z.string(), url: z.string(), label: z.string().optional(), source: z.string(), source_url: z.string().optional(), notes: z.string().optional() }).parse(input);
      const a = await createSocialAccount(ctx.actor, { clientId: need(ctx), platform: i.platform, handle: i.handle, url: i.url, label: i.label, notes: i.notes },
        { forcePending: true, source: `Propuesta de ${AGENTS[ctx.agentKey].name}: ${i.source}`.slice(0, 300), sourceUrl: i.source_url?.startsWith("http") ? i.source_url : undefined });
      return { id: a.id, estado: a.status, nota: "Registrada como PENDIENTE: un humano debe confirmarla." };
    },
  },
  clients_overview: {
    needsClient: false,
    spec: { name: "clients_overview", description: "Resumen operativo por cliente autorizado: tareas abiertas, atrasadas y datos por validar. Solo cifras agregadas.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    async run(ctx) {
      assertCan(ctx.actor, "dashboard:read");
      const cards = await dashboardCards(ctx.actor);
      return cards.map((c) => ({ cliente: c.client.tradeName, estado: c.client.status, tareas_abiertas: c.openTasks, atrasadas: c.overdueTasks, datos_por_validar: c.pendingValidations, proyectos_activos: c.activeProjects }));
    },
  },
};

/** Búsqueda web del proveedor (solo lectura; qué agentes la tienen se define en agents.ts). Se desactiva con AI_WEB_SEARCH=0. */
export const webSearchTool = (maxUses: number): LlmTool => ({ type: "web_search_20250305", name: "web_search", max_uses: maxUses, user_location: { type: "approximate", country: "MX" } });
export const webSearchEnabled = () => process.env.AI_WEB_SEARCH !== "0";

/** Especificaciones visibles para el modelo: solo las del agente y válidas para el modo (con/sin cliente). */
export function toolSpecsFor(agent: AgentKey, hasClient: boolean): LlmTool[] {
  const specs = AGENTS[agent].tools.map((n) => TOOLS[n]).filter((t): t is ToolDef => !!t && (hasClient || !t.needsClient)).map((t) => t.spec);
  // La búsqueda web solo existe con un cliente seleccionado: sin cliente no hay dónde registrar hallazgos.
  const web = AGENTS[agent].webSearch;
  if (web && hasClient && webSearchEnabled()) specs.push(webSearchTool(web.maxUses));
  return specs;
}

export function toolAllowed(agent: AgentKey, name: string, hasClient: boolean): ToolDef | null {
  if (!AGENTS[agent].tools.includes(name)) return null;
  const t = TOOLS[name];
  if (!t || (t.needsClient && !hasClient)) return null;
  return t;
}

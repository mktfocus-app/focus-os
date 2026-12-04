import { z } from "zod";

/** Eventos que pueden disparar una automatización. Los emiten los servicios o la revisión programada. */
export const AUTOMATION_EVENTS = ["approval.requested", "approval.approved", "approval.rejected", "content.created", "task.overdue", "calendar.due_soon"] as const;
export type AutomationEventType = (typeof AUTOMATION_EVENTS)[number];

/** Datos del evento disponibles para condiciones y plantillas ({{cliente}}, {{titulo}}…). */
export type EventData = {
  cliente?: string; titulo?: string; tipo?: string; plataforma?: string; fecha?: string; nota?: string; agente?: string; nivel?: string;
  href?: string; assigneeId?: string | null; requesterId?: string | null;
};
export type AutomationEvent = { type: AutomationEventType; clientId: string; eventId: string; data: EventData };

const list = z.array(z.string().trim().min(1).max(60)).max(20).optional();
/** Cada filtro, si se indica, debe coincidir con el evento. Sin filtros = aplica a todos los eventos de ese tipo. */
export const conditionSchema = z.object({ kinds: list, levels: list, platforms: list, agents: list }).strict();
export type Condition = z.infer<typeof conditionSchema>;

const text = (max: number) => z.string().trim().max(max);
/**
 * Acciones permitidas: SOLO internas y de bajo riesgo. No existe una acción para publicar, enviar mensajes a clientes,
 * mover presupuesto ni cambiar aprobaciones: eso siempre es una decisión humana.
 */
export const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create_task"),
    title: text(200).min(3, "El título de la tarea es obligatorio"),
    description: text(2000).optional(),
    priority: z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]).default("MEDIA"),
    dueInDays: z.number().int().min(0).max(90).optional(),
    departmentKey: z.enum(["INVESTIGACION", "CREATIVO", "PRODUCCION", "COMMUNITY", "ADMINISTRACION"]).optional(),
    assignee: z.enum(["none", "assignee", "requester"]).default("none"),
  }).strict(),
  z.object({
    type: z.literal("notify"),
    target: z.enum(["admins", "assignee", "requester", "role"]),
    role: text(40).optional(),
    title: text(200).min(3, "El título del aviso es obligatorio"),
    body: text(1000).optional(),
    href: text(200).optional(),
  }).strict(),
]);
export type Action = z.infer<typeof actionSchema>;

export const EVENT_LABEL: Record<AutomationEventType, string> = {
  "approval.requested": "Se solicita una aprobación", "approval.approved": "Se aprueba un contenido", "approval.rejected": "Se rechaza un contenido",
  "content.created": "Se guarda un contenido nuevo", "task.overdue": "Una tarea se atrasa", "calendar.due_soon": "Una publicación está a menos de 24 h",
};

/** Plantillas listas para activar con un clic. */
export type Template = { key: string; name: string; description: string; event: AutomationEventType; condition?: Condition; action: Action };
const REVIEWED = ["REVISION", "OBLIGATORIA"];
export const TEMPLATES: Template[] = [
  { key: "aviso_aprobacion_pendiente", name: "Avisar al administrador de una aprobación pendiente", description: "Cada vez que alguien solicita aprobar un contenido, el administrador recibe una notificación.",
    event: "approval.requested", action: { type: "notify", target: "admins", title: "Aprobación pendiente: {{titulo}}", body: "{{cliente}} · {{tipo}} · {{nivel}}", href: "/aprobaciones" } },
  { key: "tarea_al_aprobar", name: "Crear tarea de programación al aprobar un contenido", description: "Cuando se aprueba un contenido (no los internos), se crea una tarea para el equipo de Community: programarlo en el calendario.",
    event: "approval.approved", condition: { levels: REVIEWED }, action: { type: "create_task", title: "Programar en el calendario: {{titulo}}", description: "Contenido aprobado de {{cliente}} ({{tipo}}). Agrégalo al Calendario Editorial.", priority: "MEDIA", dueInDays: 2, departmentKey: "COMMUNITY", assignee: "none" } },
  { key: "aviso_rechazo", name: "Avisar a quien pidió la aprobación cuando se rechaza", description: "La persona que solicitó la aprobación recibe el motivo del rechazo.",
    event: "approval.rejected", action: { type: "notify", target: "requester", title: "Contenido rechazado: {{titulo}}", body: "{{cliente}}. Motivo: {{nota}}", href: "/contenidos" } },
  { key: "tarea_al_rechazar", name: "Crear tarea de corrección al rechazar un contenido", description: "Se crea una tarea urgente para corregirlo, asignada a quien lo solicitó.",
    event: "approval.rejected", action: { type: "create_task", title: "Corregir: {{titulo}}", description: "Motivo del rechazo: {{nota}}", priority: "ALTA", dueInDays: 2, assignee: "requester" } },
  { key: "aviso_tarea_atrasada", name: "Avisar al responsable cuando su tarea se atrasa", description: "La persona asignada recibe una notificación el día que la tarea vence sin completarse.",
    event: "task.overdue", action: { type: "notify", target: "assignee", title: "Tarea atrasada: {{titulo}}", body: "{{cliente}} · venció el {{fecha}}", href: "/tareas" } },
  { key: "aviso_publicacion_proxima", name: "Avisar al equipo de Community de una publicación próxima", description: "Cuando una publicación programada está a menos de 24 horas, el equipo de Community recibe un aviso.",
    event: "calendar.due_soon", action: { type: "notify", target: "role", role: "COMMUNITY", title: "Publicación próxima: {{titulo}}", body: "{{cliente}} · {{plataforma}} · {{fecha}}", href: "/calendario" } },
  { key: "aviso_contenido_de_agente", name: "Avisar cuando un agente IA guarda un contenido", description: "El administrador recibe una notificación cuando cualquier agente entrega un contenido (los manuales no avisan).",
    event: "content.created", condition: { agents: ["investigacion", "creativo", "produccion", "community", "administrativo"] }, action: { type: "notify", target: "admins", title: "Nuevo contenido del agente {{agente}}", body: "{{cliente}} · {{tipo}} · {{titulo}}", href: "/contenidos" } },
];

/** Sustituye {{variable}} con los datos del evento. Lo desconocido queda vacío. */
export function render(template: string, data: EventData): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => {
    const v = (data as Record<string, unknown>)[k];
    return typeof v === "string" ? v : "";
  });
}

/** ¿El evento cumple la condición? (cada filtro indicado debe contener el valor del evento) */
export function matchesCondition(cond: Condition | null | undefined, data: EventData): boolean {
  if (!cond) return true;
  const check = (allowed: string[] | undefined, value: string | undefined) => !allowed?.length || (value !== undefined && allowed.includes(value));
  return check(cond.kinds, data.tipo) && check(cond.levels, data.nivel) && check(cond.platforms, data.plataforma) && check(cond.agents, data.agente);
}

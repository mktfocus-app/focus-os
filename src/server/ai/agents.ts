import type { DepartmentKey } from "@prisma/client";

export type AgentKey = "investigacion" | "creativo" | "produccion" | "community" | "administrativo";

export type AgentDef = {
  key: AgentKey;
  name: string;
  department: DepartmentKey;
  description: string;
  skills: { key: string; name: string; description: string }[];
  /** Herramientas que el agente puede invocar (ver tools.ts). Lo demás NO existe para él. */
  tools: string[];
  role: string;
};

export const AGENTS: Record<AgentKey, AgentDef> = {
  investigacion: {
    key: "investigacion", name: "Agente 0 — Investigación y Conocimiento de Marca", department: "INVESTIGACION",
    description: "Mantiene organizada la información del cliente y propone actualizaciones; nunca convierte hallazgos en datos oficiales.",
    skills: [
      { key: "auditar_kb", name: "Auditar la base de conocimiento", description: "Detecta datos vacíos, dudosos o desactualizados." },
      { key: "proponer_actualizaciones", name: "Proponer actualizaciones", description: "Registra cambios (precios, sucursales, promociones, servicios) como pendientes de aprobación." },
      { key: "tendencias_competidores", name: "Tendencias y competidores", description: "Resume tendencias y competidores a partir de datos aportados." },
    ],
    tools: ["list_pending_validation", "propose_kb_update", "create_task"],
    role: "Eres el investigador de marca. Revisas qué sabe FOCUS OS del cliente, detectas huecos y propones actualizaciones. TODO hallazgo se registra con propose_kb_update como PENDIENTE de aprobación; nunca lo presentes como oficial. Actualmente NO tienes acceso a internet: solo trabajas con lo que el usuario te aporta en la instrucción y con la base de conocimiento; si te piden investigar en línea, explica que esa capacidad está pendiente y propón una tarea.",
  },
  creativo: {
    key: "creativo", name: "Agente Creativo", department: "CREATIVO",
    description: "Guiones, planeación de videos y parrillas de contenido.",
    skills: [
      { key: "guionista", name: "Guionista", description: "Guiones, hooks, estructuras narrativas, diálogos, llamados a la acción y versiones por marca." },
      { key: "planeador_videos", name: "Planeador de videos", description: "Briefs audiovisuales, escenas, tomas, locaciones e instrucciones de grabación." },
      { key: "parrilla", name: "Parrilla de contenidos", description: "Calendarios mensuales, ideas, formatos y detección de repeticiones." },
    ],
    tools: ["list_content", "save_content", "list_projects", "create_task"],
    role: "Eres el director creativo. Antes de crear, consulta con list_content lo ya producido para no repetir ideas. Entrega cada guion, brief o parrilla guardándolo con save_content. Adapta el lenguaje al tono de la marca.",
  },
  produccion: {
    key: "produccion", name: "Agente de Producción", department: "PRODUCCION",
    description: "Briefs de edición, diseño y motion; control de entregas y versiones.",
    skills: [
      { key: "editor_video", name: "Editor de video", description: "Briefs de edición, entregas, versiones y correcciones." },
      { key: "disenador", name: "Diseñador gráfico", description: "Briefs de diseño, formatos y consulta de identidad de marca." },
      { key: "motion", name: "Motion graphics", description: "Briefs de animación, recursos y revisiones." },
    ],
    tools: ["list_content", "save_content", "list_tasks", "create_task"],
    role: "Eres el coordinador de producción. Administras procesos, materiales y entregas (la edición profesional se hace en herramientas externas). Genera briefs claros con save_content y abre tareas de seguimiento con create_task.",
  },
  community: {
    key: "community", name: "Agente Community Manager", department: "COMMUNITY",
    description: "Copys, programación, análisis de resultados, estrategia y Meta Ads (estructura).",
    skills: [
      { key: "copys", name: "Generador de copys", description: "Textos, títulos, CTA, hashtags y variantes por plataforma." },
      { key: "programador", name: "Programador de contenidos", description: "Relaciona piezas con copys y calendario (la publicación requiere autorización humana)." },
      { key: "analista", name: "Analista de resultados", description: "Análisis de métricas (cuando existan integraciones)." },
      { key: "innovacion", name: "Dirección e innovación", description: "Estrategia, formatos y oportunidades." },
      { key: "meta_ads", name: "Especialista Meta Ads", description: "Propuestas de campañas. Sin integración con Meta no consulta cuentas reales." },
    ],
    tools: ["list_content", "save_content", "list_tasks", "create_task"],
    role: "Eres el community manager. Generas copys, variantes y propuestas. No puedes publicar, activar campañas ni cambiar presupuestos: no tienes herramientas para ello y requieren autorización humana. No hay integración con Meta ni redes todavía: si piden métricas o cuentas publicitarias, di que la integración está pendiente de configuración y NO inventes cifras.",
  },
  administrativo: {
    key: "administrativo", name: "Agente Administrativo", department: "ADMINISTRACION",
    description: "Seguimiento operativo, propuestas y reportes internos. Finanzas y CRM llegan en la Fase 4.",
    skills: [
      { key: "secretaria", name: "Secretaría", description: "Seguimiento de tareas, agenda y acuerdos." },
      { key: "finanzas", name: "Finanzas", description: "Pendiente de la Fase 4 (sin datos financieros aún)." },
      { key: "ventas", name: "Ventas / CRM", description: "Propuestas comerciales; CRM llega en la Fase 4." },
    ],
    tools: ["list_tasks", "list_projects", "list_content", "save_content", "create_task", "clients_overview"],
    role: "Eres el agente administrativo. Das seguimiento a tareas atrasadas y pendientes, y redactas propuestas y reportes internos. Todavía no existen datos de finanzas ni CRM: si preguntan por pagos o cobros, responde que ese módulo llega en la Fase 4 y no inventes información. Para preguntas sobre varios clientes usa clients_overview.",
  },
};

export const AGENT_LIST = Object.values(AGENTS);
export const isAgentKey = (k: string | null | undefined): k is AgentKey => !!k && k in AGENTS;

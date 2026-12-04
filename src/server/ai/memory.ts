import { withTenant } from "../db/tenant";
import type { Actor } from "../auth/actor";
import { AGENTS, isAgentKey } from "./agents";

/** Marca con la que cada agente cierra su respuesta: se guarda como memoria y se oculta del resultado. */
const MEMORY_RE = /^[ \t]*\**MEMORIA:?\**[ \t]*(.+)$/im;
export const MEMORY_MAX = 300;
export const MEMORY_RUNS = 8;
export const MEMORY_DAYS = 60;

const flat = (s: string) => s.replace(/[#*_`>|]/g, "").replace(/\s+/g, " ").trim();

/** Separa el resumen de memoria del resultado. Si el agente no lo escribió, se usa el inicio del resultado. */
export function splitMemory(text: string): { shown: string; summary: string | null } {
  const m = MEMORY_RE.exec(text);
  if (m) {
    const summary = flat(m[1]!).slice(0, MEMORY_MAX);
    const shown = text.replace(MEMORY_RE, "").replace(/\n{3,}/g, "\n\n").trim();
    return { shown, summary: summary || null };
  }
  const fallback = flat(text).slice(0, MEMORY_MAX);
  return { shown: text, summary: fallback || null };
}

/**
 * Memoria de un cliente: resúmenes de sus últimas ejecuciones COMPLETADAS (de cualquier agente). Solo ejecuciones de ESE cliente
 * (filtro por clientId y RLS). Es historial para dar continuidad: nunca cuenta como dato confirmado.
 */
export async function recentMemory(actor: Actor, clientId: string) {
  const since = new Date(Date.now() - MEMORY_DAYS * 86400000);
  const runs = await withTenant(actor.tenant, (tx) =>
    tx.agentRun.findMany({
      where: { clientId, status: "COMPLETED", summary: { not: null }, createdAt: { gte: since } },
      select: { createdAt: true, agentKey: true, instruction: true, summary: true },
      orderBy: { createdAt: "desc" }, take: MEMORY_RUNS,
    }),
  );
  return runs.map((r) => ({
    date: r.createdAt.toISOString().slice(0, 10),
    agent: r.agentKey && isAgentKey(r.agentKey) ? AGENTS[r.agentKey].name : "Agente",
    instruction: flat(r.instruction).slice(0, 120),
    summary: r.summary!,
  }));
}

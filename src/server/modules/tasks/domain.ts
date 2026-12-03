import type { TaskStatus } from "@prisma/client";

/** Flujo permitido de estados. Las transiciones inválidas se rechazan en el servicio. */
export const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  PENDIENTE: ["EN_PROCESO"],
  EN_PROCESO: ["EN_REVISION", "PENDIENTE"],
  EN_REVISION: ["CORRECCIONES", "APROBADA"],
  CORRECCIONES: ["EN_PROCESO", "EN_REVISION"],
  APROBADA: ["COMPLETADA", "CORRECCIONES"],
  COMPLETADA: ["EN_PROCESO"], // reabrir
};

export const canTransition = (from: TaskStatus, to: TaskStatus) => TRANSITIONS[from].includes(to);

/** ¿Añadir la arista task→dependsOn crea un ciclo? `edges` = pares [tarea, dependeDe]. */
export function createsCycle(edges: Array<[string, string]>, taskId: string, dependsOnId: string): boolean {
  if (taskId === dependsOnId) return true;
  const deps = new Map<string, string[]>();
  for (const [a, b] of edges) deps.set(a, [...(deps.get(a) ?? []), b]);
  const stack = [dependsOnId];
  const seen = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === taskId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    stack.push(...(deps.get(cur) ?? []));
  }
  return false;
}

import type { KbEntry } from "@prisma/client";
import { withTenant } from "../db/tenant";
import type { Actor } from "../auth/actor";
import { getUsableFacts } from "../modules/kb/service";

const clip = (s: string | null, n = 500) => (s && s.length > n ? `${s.slice(0, n)}…` : (s ?? ""));
const MAX_CHARS = 28000;

/**
 * Memoria contextual de UN cliente. Solo incluye datos de ese expediente y separa lo AFIRMABLE (confirmado)
 * de lo NO CONFIRMADO (pendiente/dudoso). Nunca recibe datos de otros clientes: la consulta filtra por clientId y RLS.
 */
export async function buildClientContext(actor: Actor, clientId: string) {
  const [facts, client, pending] = await Promise.all([
    getUsableFacts(actor, clientId),
    withTenant(actor.tenant, (tx) => tx.client.findUnique({ where: { id: clientId }, include: { brands: true } })),
    withTenant(actor.tenant, (tx) => tx.kbEntry.findMany({ where: { clientId, status: "PENDIENTE_APROBACION" }, include: { brand: { select: { name: true } } }, orderBy: [{ category: "asc" }, { field: "asc" }] })),
  ]);
  if (!client) return null;

  const line = (e: KbEntry & { brand?: { name: string } | null }) =>
    `- [${e.category}] ${e.field}${e.brand ? ` (${e.brand.name})` : ""}${e.location ? ` @ ${e.location}` : ""}: ${clip(e.value)}`;

  const restrictions = facts.filter((f) => f.category === "RESTRICCIONES");
  const rest = facts.filter((f) => f.category !== "RESTRICCIONES");
  const brandName = new Map(client.brands.map((b) => [b.id, b.name]));
  const withBrand = (e: KbEntry) => ({ ...e, brand: e.brandId ? { name: brandName.get(e.brandId) ?? "" } : null });

  let text = [
    `CLIENTE: ${client.tradeName}${client.groupName ? ` (grupo ${client.groupName}; expediente INDEPENDIENTE)` : ""}`,
    `Sector: ${client.sector}${client.requiresProfessionalReview ? " — REQUIERE revisión profesional de todo contenido médico/sanitario/legal" : ""}`,
    `Unidades de marca: ${client.brands.map((b) => `${b.name}${b.tagline ? ` («${b.tagline}»)` : ""}`).join("; ")}`,
    "",
    "## RESTRICCIONES DE COMUNICACIÓN (obligatorias)",
    ...(restrictions.length ? restrictions.map((e) => line(withBrand(e))) : ["(ninguna registrada)"]),
    "",
    "## DATOS CONFIRMADOS (puedes afirmarlos en los materiales)",
    ...(rest.length ? rest.map((e) => line(withBrand(e))) : ["(ninguno)"]),
    "",
    "## DATOS NO CONFIRMADOS (puedes consultarlos, PROHIBIDO afirmarlos como hechos en materiales publicitarios)",
    ...pending.map((e) => `- [${e.category}] ${e.field}${e.brand ? ` (${e.brand.name})` : ""}: ${e.value ? `${clip(e.value, 300)} ⟵ SIN CONFIRMAR` : "FALTA EL DATO (sin valor)"}`),
  ].join("\n");
  if (text.length > MAX_CHARS) text = `${text.slice(0, MAX_CHARS)}\n…(contexto truncado)`;
  return { client, text, confirmed: facts.length, pending: pending.length };
}

import type { KbCategory, KbStatus, Sector, VerificationType } from "@prisma/client";

export type SeedEntry = {
  category: KbCategory;
  field: string;
  value: string | null;
  status: KbStatus;
  verificationType: VerificationType;
  source: string;
  sourceUrl?: string;
  location?: string;
  brand?: string; // nombre de la unidad de marca
  isSensitive?: boolean;
  note?: string;
};

export type SeedClient = {
  slug: string;
  tradeName: string;
  groupName?: string;
  sector: Sector;
  requiresProfessionalReview: boolean;
  summary: string;
  brands: { name: string; slug: string; tagline?: string; description?: string; isPrimary?: boolean }[];
  entries: SeedEntry[];
};

const FOCUS_SRC = "Proporcionado por FOCUS (anexo maestro)";
const ANEXO = "Fuente indicada en el anexo maestro de FOCUS; no re-consultada en vivo (sin acceso de red en el entorno de desarrollo). Pendiente de verificación por el Agente 0.";

/** Dato proporcionado por el administrador de FOCUS. */
export const focus = (category: KbCategory, field: string, value: string, extra: Partial<SeedEntry> = {}): SeedEntry => ({
  category, field, value, status: "PROPORCIONADO_POR_FOCUS", verificationType: "FOCUS", source: FOCUS_SRC, ...extra,
});

/** Dato de sitio/perfil oficial del cliente, según el anexo. */
export const official = (category: KbCategory, field: string, value: string, sourceUrl: string, extra: Partial<SeedEntry> = {}): SeedEntry => ({
  category, field, value, status: "CONFIRMADO_OFICIAL", verificationType: "OFICIAL", source: "Sitio/perfil oficial indicado en el anexo", sourceUrl, note: ANEXO, ...extra,
});

/** Dato de directorio, publicación o fuente externa, según el anexo. */
export const secondary = (category: KbCategory, field: string, value: string, sourceUrl: string, extra: Partial<SeedEntry> = {}): SeedEntry => ({
  category, field, value, status: "CONFIRMADO_SECUNDARIO", verificationType: "SECUNDARIA", source: "Fuente pública secundaria indicada en el anexo", sourceUrl, note: ANEXO, ...extra,
});

/** Dato con valor hallado públicamente pero que requiere validación antes de usarse. */
export const unverified = (category: KbCategory, field: string, value: string, source: string, sourceUrl: string | undefined, note: string, extra: Partial<SeedEntry> = {}): SeedEntry => ({
  category, field, value, status: "PENDIENTE_APROBACION", verificationType: "NINGUNA", source, sourceUrl, note: `${note} ${ANEXO}`, ...extra,
});

/** Dato no encontrado/no proporcionado: valor vacío + solicitud de aprobación. */
export const pending = (category: KbCategory, field: string, note = "Dato no proporcionado ni localizado. Requiere captura y validación.", extra: Partial<SeedEntry> = {}): SeedEntry => ({
  category, field, value: null, status: "PENDIENTE_APROBACION", verificationType: "NINGUNA", source: "Anexo maestro: dato pendiente de aprobación", note, ...extra,
});

/** Restricción de comunicación (proporcionada por FOCUS). */
export const rule = (field: string, value: string, extra: Partial<SeedEntry> = {}): SeedEntry =>
  focus("RESTRICCIONES", field, value, extra);

/** Controles obligatorios del sector salud (PerfilAT Monterrey/México/Kids y BalanC). */
export const healthRules = (): SeedEntry[] => [
  rule("Revisión profesional", "Todo contenido médico debe pasar por aprobación profesional antes de publicarse."),
  rule("Sin diagnósticos por IA", "Los agentes no generan diagnósticos médicos ni modifican indicaciones médicas."),
  rule("Sin promesas de resultados", "No prometer resultados ni hacer afirmaciones médicas sin respaldo."),
  rule("Datos de pacientes", "No usar expedientes clínicos, diagnósticos, fotografías identificables ni datos sensibles de pacientes para alimentar la memoria de los agentes."),
  rule("Aislamiento entre marcas", "No reutilizar información de pacientes de otras marcas."),
  rule("Promociones y afirmaciones sanitarias", "Promociones y afirmaciones sanitarias se someten a revisión antes de usarse."),
  rule("Precios y promociones", "No publicar precios ni promociones sin confirmación oficial aprobada.", { isSensitive: true }),
];

/** Datos comerciales que siempre quedan pendientes para cualquier cliente. */
export const commonPending = (): SeedEntry[] => [
  pending("CONTRATACION_FOCUS", "Paquetes contratados con FOCUS"),
  pending("CONTRATACION_FOCUS", "Cantidades mensuales de videos y diseños"),
  pending("ACCESOS", "Redes sociales oficiales"),
  pending("ACCESOS", "Cuentas publicitarias"),
  pending("CONTRATACION_FOCUS", "Presupuesto publicitario", undefined, { isSensitive: true }),
  pending("IDENTIDAD_MARCA", "Manual de identidad oficial"),
];

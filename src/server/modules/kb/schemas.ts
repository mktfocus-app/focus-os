import { z } from "zod";

const opt = (max: number) => z.string().trim().max(max).transform((v) => (v === "" ? null : v)).nullable().optional();
const optUrl = z.union([z.literal(""), z.url("URL inválida")]).transform((v) => v || null).nullable().optional();

export const CATEGORIES = [
  "EMPRESA","HISTORIA","SERVICIOS","PRODUCTOS","SUCURSALES","DIRECCIONES","CONTACTOS","PUBLICO_OBJETIVO",
  "IDENTIDAD_MARCA","MANUAL_COMUNICACION","TONO_VOZ","PROMOCIONES","PRECIOS","COMPETIDORES","PREGUNTAS_FRECUENTES",
  "CAMPANAS_ANTERIORES","RESULTADOS","RESTRICCIONES","DOCUMENTOS","CONTRATACION_FOCUS","ACCESOS","OTRO",
] as const;

export const kbEntryInput = z.object({
  category: z.enum(CATEGORIES),
  field: z.string().trim().min(2, "El campo es obligatorio").max(200),
  value: opt(4000),
  brandId: z.union([z.literal(""), z.uuid()]).transform((v) => v || null).nullable().optional(),
  location: opt(200),
  source: opt(300),
  sourceUrl: optUrl,
  isSensitive: z.coerce.boolean().default(false),
});
export type KbEntryInput = z.infer<typeof kbEntryInput>;

export const approveInput = z.object({
  verificationType: z.enum(["OFICIAL", "SECUNDARIA", "FOCUS"]),
  value: opt(4000), // permite editar y aprobar en un solo paso
  evidenceUrl: optUrl,
  note: opt(1000),
});

export const rejectInput = z.object({ note: z.string().trim().min(3, "Indica el motivo del rechazo").max(1000) });
export const evidenceRequestInput = z.object({ note: z.string().trim().min(3, "Indica qué evidencia se requiere").max(1000) });
export const evidenceAttachInput = z.object({
  evidenceUrl: z.url("URL inválida"),
  note: opt(1000),
});
export const editInput = z.object({
  field: z.string().trim().min(2).max(200),
  value: opt(4000),
  source: opt(300),
  sourceUrl: optUrl,
  location: opt(200),
});

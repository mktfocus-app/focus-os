import { z } from "zod";
import { CATEGORIES } from "../kb/schemas";
import { norm } from "../services/catalog";
import { parseCsv } from "./csv";

/** Columnas de la hoja de datos de clientes, en este orden. */
export const COLUMNS = ["Cliente", "Unidad de marca", "Sección", "Dato", "Sucursal o ubicación", "Valor", "Fuente", "Enlace", "Notas"] as const;
export const MAX_ROWS = 3000;
export const MAX_CELL = 4000;

const ALIASES: Record<keyof SheetRow, string[]> = {
  row: [], client: ["cliente"], brand: ["unidad de marca", "unidad", "marca"], section: ["seccion"], field: ["dato", "campo"],
  location: ["sucursal o ubicacion", "sucursal", "ubicacion"], value: ["valor"], source: ["fuente"], url: ["enlace", "url", "link"], notes: ["notas", "nota"],
};

export const rowSchema = z.object({
  row: z.number().int().min(1),
  client: z.string().max(200), brand: z.string().max(200), section: z.string().max(100), field: z.string().max(300),
  location: z.string().max(300), value: z.string().max(MAX_CELL), source: z.string().max(500), url: z.string().max(500), notes: z.string().max(1000),
});
export type SheetRow = z.infer<typeof rowSchema>;

// ── Secciones ──
export const SPECIAL = { ficha: "Ficha del cliente", redes: "Redes sociales", contratados: "Servicios contratados" } as const;
export const CATEGORY_LABEL: Record<(typeof CATEGORIES)[number], string> = {
  EMPRESA: "Empresa", HISTORIA: "Historia", SERVICIOS: "Servicios que ofrece", PRODUCTOS: "Productos", SUCURSALES: "Sucursales y horarios", DIRECCIONES: "Direcciones",
  CONTACTOS: "Contactos", PUBLICO_OBJETIVO: "Público objetivo", IDENTIDAD_MARCA: "Identidad de marca", MANUAL_COMUNICACION: "Manual de comunicación", TONO_VOZ: "Tono de voz",
  PROMOCIONES: "Promociones", PRECIOS: "Precios y tarifas", COMPETIDORES: "Competidores", PREGUNTAS_FRECUENTES: "Preguntas frecuentes", CAMPANAS_ANTERIORES: "Campañas anteriores",
  RESULTADOS: "Resultados", RESTRICCIONES: "Restricciones", DOCUMENTOS: "Documentos", CONTRATACION_FOCUS: "Contratación con FOCUS", ACCESOS: "Accesos y cuentas", OTRO: "Otro",
};
export const ALL_SECTION_LABELS = [...Object.values(SPECIAL), ...Object.values(CATEGORY_LABEL)];

export type Section = { type: "ficha" } | { type: "redes" } | { type: "contratados" } | { type: "kb"; category: (typeof CATEGORIES)[number] };
export function resolveSection(text: string): Section | null {
  const t = norm(text);
  if (!t) return null;
  if (t === norm(SPECIAL.ficha) || t === "ficha" || t === "cliente") return { type: "ficha" };
  if (t === norm(SPECIAL.redes) || t === "redes" || t === "redes sociales") return { type: "redes" };
  if (t === norm(SPECIAL.contratados) || t === "servicios contratados" || t === "contratados") return { type: "contratados" };
  for (const c of CATEGORIES) if (t === norm(c) || t === norm(c.replace(/_/g, " ")) || t === norm(CATEGORY_LABEL[c])) return { type: "kb", category: c };
  return null;
}

// ── Campos de la ficha del cliente ──
export const FICHA_FIELDS = [
  { key: "legalName", label: "Razón social", aliases: ["razon social"] },
  { key: "contactName", label: "Contacto (nombre)", aliases: ["contacto", "nombre de contacto", "contacto nombre"] },
  { key: "contactPhone", label: "Teléfono de contacto", aliases: ["telefono", "telefono de contacto", "whatsapp de contacto"] },
  { key: "contactEmail", label: "Correo de contacto", aliases: ["correo", "email", "correo de contacto"] },
  { key: "startDate", label: "Fecha de inicio con FOCUS", aliases: ["fecha de inicio", "inicio con focus", "fecha de inicio con focus"] },
] as const;
export type FichaKey = (typeof FICHA_FIELDS)[number]["key"];
export const fichaKeyFromText = (t: string): FichaKey | null => {
  const n = norm(t).replace(/[^a-z0-9 ]/g, "").trim();
  return FICHA_FIELDS.find((f) => norm(f.label).replace(/[^a-z0-9 ]/g, "") === n || (f.aliases as readonly string[]).includes(n))?.key ?? null;
};

// ── Lectura de la hoja ──
export type ParsedSheet = { rows: SheetRow[]; errors: { row: number; message: string }[] };

/**
 * Lee el CSV exportado de la hoja. Las filas cuya primera celda empieza con «#» son instrucciones y se ignoran;
 * el encabezado puede estar en cualquier fila y las columnas, en cualquier orden.
 */
export function parseSheet(text: string): ParsedSheet {
  if (text.includes("�")) return { rows: [], errors: [{ row: 0, message: "El archivo no está en UTF-8 (se ven caracteres dañados). Guárdalo como «CSV UTF-8» y vuelve a subirlo." }] };
  const records = parseCsv(text);
  const isComment = (r: string[]) => (r[0] ?? "").trim().startsWith("#");
  const headerIdx = records.findIndex((r) => !isComment(r) && ["cliente", "dato", "valor"].every((h) => r.some((c) => norm(c) === h)));
  if (headerIdx < 0) return { rows: [], errors: [{ row: 0, message: "No encontré el encabezado (Cliente, Dato, Valor…). Sube el archivo exportado de la hoja de datos, sin quitar la fila de encabezados." }] };
  const header = records[headerIdx]!.map(norm);
  const col = {} as Record<keyof SheetRow, number>;
  for (const k of Object.keys(ALIASES) as (keyof SheetRow)[]) { if (k === "row") continue; col[k] = header.findIndex((h) => ALIASES[k].includes(h)); }
  const rows: SheetRow[] = [], errors: ParsedSheet["errors"] = [];
  for (let i = headerIdx + 1; i < records.length; i++) {
    const r = records[i]!;
    if (isComment(r) || r.every((c) => !c.trim())) continue;
    const get = (k: keyof SheetRow) => (col[k] >= 0 ? (r[col[k]] ?? "").trim() : "");
    if (rows.length >= MAX_ROWS) { errors.push({ row: i + 1, message: `La hoja tiene más de ${MAX_ROWS} filas con datos; divídela en partes.` }); break; }
    const parsed = rowSchema.safeParse({ row: i + 1, client: get("client"), brand: get("brand"), section: get("section"), field: get("field"), location: get("location"), value: get("value"), source: get("source"), url: get("url"), notes: get("notes") });
    if (!parsed.success) { errors.push({ row: i + 1, message: "Una celda es demasiado larga." }); continue; }
    rows.push(parsed.data);
  }
  return { rows, errors };
}

/**
 * Catálogo de servicios que FOCUS contrata con sus clientes. Algunos se pueden MEDIR con lo que el sistema ya sabe
 * (publicaciones marcadas como publicadas, guiones, copys y parrillas producidos en el mes); los demás se registran
 * solo como cantidad contratada, sin inventar una medición.
 */
export const SERVICE_KEYS = ["PUBLICACIONES", "GUIONES", "COPYS", "PARRILLA", "VIDEOS", "DISENOS", "CAMPANAS", "REPORTES", "GESTION", "OTRO"] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];
export type Measure = { type: "published" } | { type: "content"; kind: string };

export const SERVICE_CATALOG: { key: ServiceKey; label: string; measure?: Measure; aliases: string[] }[] = [
  { key: "PUBLICACIONES", label: "Publicaciones en redes (posts, reels, historias)", measure: { type: "published" }, aliases: ["publicaciones", "posts", "post", "reels", "historias", "publicaciones en redes"] },
  { key: "GUIONES", label: "Guiones de video", measure: { type: "content", kind: "GUION" }, aliases: ["guiones", "guion", "guiones de video"] },
  { key: "COPYS", label: "Copys", measure: { type: "content", kind: "COPY" }, aliases: ["copys", "copy", "textos"] },
  { key: "PARRILLA", label: "Parrilla mensual de contenidos", measure: { type: "content", kind: "PARRILLA" }, aliases: ["parrilla", "parrillas", "parrilla de contenidos", "calendario de contenidos"] },
  { key: "VIDEOS", label: "Videos (grabación y edición)", aliases: ["videos", "video", "edicion de video", "grabacion"] },
  { key: "DISENOS", label: "Diseños gráficos", aliases: ["disenos", "diseno", "diseno grafico", "disenos graficos", "flyers", "artes"] },
  { key: "CAMPANAS", label: "Campañas publicitarias", aliases: ["campanas", "campana", "campanas publicitarias", "publicidad", "meta ads", "anuncios"] },
  { key: "REPORTES", label: "Reportes mensuales", aliases: ["reportes", "reporte", "reporte mensual", "reportes mensuales", "informe"] },
  { key: "GESTION", label: "Gestión de redes (community management)", aliases: ["gestion", "gestion de redes", "community", "community management", "manejo de redes"] },
  { key: "OTRO", label: "Otro servicio", aliases: ["otro", "otro servicio", "otros"] },
];

export const serviceLabel = (key: string) => SERVICE_CATALOG.find((s) => s.key === key)?.label ?? key;

/** Texto sin acentos, en minúsculas y sin espacios repetidos: para comparar lo que escribe una persona. */
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Convierte lo que escribió una persona («Posts», «Diseño gráfico», «CAMPANAS»…) en una clave del catálogo. */
export function serviceKeyFromText(text: string): ServiceKey | null {
  const t = norm(text).replace(/[^a-z0-9 ]/g, "").trim();
  if (!t) return null;
  const byKey = SERVICE_CATALOG.find((s) => norm(s.key) === t);
  if (byKey) return byKey.key;
  const byLabel = SERVICE_CATALOG.find((s) => norm(s.label).replace(/[^a-z0-9 ]/g, "") === t || s.aliases.includes(t));
  return byLabel?.key ?? null;
}

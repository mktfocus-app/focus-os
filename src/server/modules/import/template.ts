import { CATEGORY_LABEL, COLUMNS, FICHA_FIELDS, SPECIAL, type FichaKey } from "./sheet";
import { SERVICE_CATALOG, norm } from "../services/catalog";
import { SOCIAL_PLATFORMS } from "../social/service";

/** Foto de un cliente para armar su parte de la hoja: lo que ya se sabe y lo que falta. */
export type Snapshot = {
  name: string;
  entries: { category: string; field: string; location?: string | null; brand?: string | null; value?: string | null; usable: boolean }[];
  accounts: { platform: string; handle: string; label?: string | null; url?: string | null; confirmed: boolean }[];
  services: { serviceKey: string; label: string; monthlyQty: number | null }[];
  ficha: Partial<Record<FichaKey, string | null>>;
};

export const INSTRUCTIONS = [
  "# HOJA DE DATOS DE CLIENTES · FOCUS OS. Escribe la información en la columna «Valor» (la amarilla). Cliente, Unidad de marca, Sección y Dato ya vienen llenos: no los cambies. Las filas sin valor se ignoran. NO escribas contraseñas, claves ni tokens de ningún tipo.",
  "# Si hay varias sucursales o cuentas, duplica la fila y escribe el nombre de la sucursal (o a qué corresponde la cuenta) en «Sucursal o ubicación». En «Fuente» anota de dónde sale el dato y en «Enlace» una URL de respaldo si la tienes. Redes sociales: el usuario sin @ o el nombre de la página, y el enlace en «Enlace».",
  "# Precios, tarifas, promociones y presupuestos se cargan como PENDIENTES para que el administrador los apruebe dentro de FOCUS OS; lo demás queda como «proporcionado por FOCUS». Al terminar: Archivo > Descargar > Valores separados por comas (.csv) y súbelo en FOCUS OS > Importar datos.",
];
/** Fila de ejemplo: empieza con «#», así que al importar se ignora. */
export const EXAMPLE_ROW = ["# EJEMPLO (no se carga)", "", "Sucursales y horarios", "Horario de la sucursal", "Sucursal Centro", "Lunes a viernes de 9:00 a 18:00; sábados de 9:00 a 14:00", "Llamada con recepción", "https://ejemplo.mx/contacto", "Así se ve una fila llena"];

const PLATFORM_NAME: Record<string, string> = { INSTAGRAM: "Instagram", FACEBOOK: "Facebook", TIKTOK: "TikTok", YOUTUBE: "YouTube", LINKEDIN: "LinkedIn", X: "X (Twitter)", WHATSAPP: "WhatsApp", OTRO: "Otra red" };
/** Datos que cualquier cliente debería tener y que la plantilla inicial no siempre trae. */
const COMMON: [string, string][] = [
  ["EMPRESA", "Sitio web oficial"], ["EMPRESA", "Responsable de la cuenta en FOCUS"], ["PUBLICO_OBJETIVO", "Público objetivo"], ["COMPETIDORES", "Competidores principales"],
  ["PREGUNTAS_FRECUENTES", "Preguntas frecuentes"], ["TONO_VOZ", "Tono de comunicación"], ["RESTRICCIONES", "Lo que nunca se debe decir"],
  ["IDENTIDAD_MARCA", "Hashtags oficiales"], ["IDENTIDAD_MARCA", "Frase de marca"],
];
const BRANCH_ROWS = ["Dirección de la sucursal", "Teléfono de la sucursal", "Horario de la sucursal"];
/** Estos dos datos ahora salen de «Servicios contratados» y «Redes sociales»: no se piden dos veces. */
const REPLACED = new Set(["CONTRATACION_FOCUS|paquetes contratados con focus", "CONTRATACION_FOCUS|cantidades mensuales de videos y disenos", "ACCESOS|redes sociales oficiales"]);

type Row = Record<(typeof COLUMNS)[number], string>;
const blank = (client: string): Row => ({ Cliente: client, "Unidad de marca": "", Sección: "", Dato: "", "Sucursal o ubicación": "", Valor: "", Fuente: "", Enlace: "", Notas: "" });

/**
 * `full=false` (por defecto) = hoja CORTA: solo las redes sociales de cada cliente.
 * Lo demás (direcciones, teléfonos, horarios, servicios) lo busca el Agente 0 en internet cuando se le pide; los servicios contratados se capturan en FOCUS OS > Servicios.
 * `full=true` = hoja completa con todos los datos pendientes.
 */
export function buildTemplate(snaps: Snapshot[], full = false): string[][] {
  const out: Row[] = [];
  for (const s of snaps) {
    const add = (r: Partial<Row>) => out.push({ ...blank(s.name), ...r });
    if (full) for (const f of FICHA_FIELDS) add({ Sección: SPECIAL.ficha, Dato: f.label, Valor: s.ficha[f.key] ?? "" });
    for (const p of SOCIAL_PLATFORMS.filter((x) => x !== "OTRO")) {
      const have = s.accounts.filter((a) => a.platform === p);
      if (!have.length) add({ Sección: SPECIAL.redes, Dato: PLATFORM_NAME[p]!, Notas: p === "INSTAGRAM" ? "Una fila por cuenta: duplica la fila si hay más de una." : "" });
      // Solo se rellena el «Valor» de lo ya CONFIRMADO; una propuesta pendiente va en Notas para que no se confirme sin querer al volver a subir la hoja.
      for (const a of have) add(a.confirmed
        ? { Sección: SPECIAL.redes, Dato: PLATFORM_NAME[p]!, Valor: a.handle, Enlace: a.url ?? "", "Sucursal o ubicación": a.label ?? "", Fuente: "Ya cargada en FOCUS OS" }
        : { Sección: SPECIAL.redes, Dato: PLATFORM_NAME[p]!, "Sucursal o ubicación": a.label ?? "", Notas: `Propuesta pendiente: @${a.handle}. Escríbela en «Valor» para confirmarla.` });
    }
    if (full) {
      for (const c of SERVICE_CATALOG.filter((x) => x.key !== "OTRO")) {
        const have = s.services.find((x) => x.serviceKey === c.key && !x.label);
        add({ Sección: SPECIAL.contratados, Dato: c.label, Valor: have?.monthlyQty != null ? String(have.monthlyQty) : "", Notas: c.key === "PUBLICACIONES" ? "Número al mes. Si no se contrata, déjalo vacío o pon 0." : "" });
      }
      add({ Sección: SPECIAL.contratados, Dato: "Otro servicio", Notas: "Si hay otro servicio, escribe su nombre en «Sucursal o ubicación» y el número al mes en «Valor»." });
    }
    const hasBranch = s.entries.some((e) => e.category === "SUCURSALES" || e.category === "DIRECCIONES");
    if (full) for (const e of s.entries) {
      if (e.usable || REPLACED.has(`${e.category}|${norm(e.field)}`)) continue;
      const branchy = ["SUCURSALES", "DIRECCIONES", "CONTACTOS"].includes(e.category);
      // Un valor sin confirmar NO se pone en «Valor» (subir la hoja sin tocarlo lo confirmaría en silencio): va en Notas.
      const current = e.value ? `Valor actual sin confirmar: «${e.value.slice(0, 200)}». Escríbelo en «Valor» para confirmarlo, o corrígelo.` : "";
      add({ "Unidad de marca": e.brand ?? "", Sección: CATEGORY_LABEL[e.category as keyof typeof CATEGORY_LABEL] ?? e.category, Dato: e.field, "Sucursal o ubicación": e.location ?? "",
        Notas: [current, branchy ? "Si hay varias sucursales, duplica la fila y escribe la sucursal en «Sucursal o ubicación»." : ""].filter(Boolean).join(" ") });
    }
    const known = new Set(s.entries.map((e) => `${e.category}|${norm(e.field)}`));
    for (const [cat, field] of COMMON) if (full && !known.has(`${cat}|${norm(field)}`)) add({ Sección: CATEGORY_LABEL[cat as keyof typeof CATEGORY_LABEL], Dato: field });
    if (full && !hasBranch) for (const f of BRANCH_ROWS) add({ Sección: CATEGORY_LABEL.SUCURSALES, Dato: f, Notas: "Duplica estas 3 filas por cada sucursal y escribe su nombre en «Sucursal o ubicación»." });
  }
  return out.map((r) => COLUMNS.map((c) => r[c]));
}

const q = (v: string) => (/[",\n\r;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** CSV de la hoja (con instrucciones arriba y BOM para Excel). Texto tal cual: aquí no se neutralizan fórmulas porque se vuelve a importar. */
export function templateCsv(rows: string[][]): string {
  const lines = [...INSTRUCTIONS.map((l) => q(l)), EXAMPLE_ROW.map(q).join(","), COLUMNS.map(q).join(","), ...rows.map((r) => r.map(q).join(","))];
  return "﻿" + lines.join("\r\n") + "\r\n";
}

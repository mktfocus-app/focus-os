/**
 * Genera la hoja de datos de clientes (CSV) a partir de la plantilla inicial (seed). Uso:
 *   npx tsx scripts/make-import-template.ts salida.csv
 * Es la misma lógica que usa FOCUS OS en «Importar datos → Descargar hoja», pero sin necesitar la base de datos.
 */
import { writeFileSync } from "node:fs";
import { SEED_CLIENTS } from "../prisma/seed-data";
import { SEED_SOCIAL } from "../prisma/seed-data/social";
import { buildTemplate, templateCsv, type Snapshot } from "../src/server/modules/import/template";

const snaps: Snapshot[] = SEED_CLIENTS.map((c) => ({
  name: c.tradeName,
  entries: c.entries.map((e) => ({ category: e.category, field: e.field, location: e.location ?? null, brand: e.brand ?? null, value: e.value ?? null, usable: e.status !== "PENDIENTE_APROBACION" })),
  accounts: SEED_SOCIAL.filter((a) => a.client === c.slug).map((a) => ({ platform: a.platform, handle: a.handle, label: a.label, url: a.platform === "INSTAGRAM" ? `https://www.instagram.com/${a.handle}/` : null, confirmed: true })),
  services: [], ficha: {},
}));
const out = process.argv[2] ?? "hoja-de-datos-de-clientes.csv";
const rows = buildTemplate(snaps);
writeFileSync(out, templateCsv(rows));
console.log(`${rows.length} filas para ${snaps.length} clientes → ${out}`);

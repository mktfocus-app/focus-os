"use server";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/guard";
import { DomainError } from "@/server/auth/actor";
import { safeData, type DataState } from "@/server/action";
import { applyImport, buildPlan, summarize, type ApplyResult, type PlanSummary } from "@/server/modules/import/plan";
import { parseSheet } from "@/server/modules/import/sheet";

const MAX_BYTES = 1_000_000;
export type Preview = { fileName: string; summary: PlanSummary; rowsCount: number; parseErrors: { row: number; message: string }[] };

async function readSheet(fd: FormData) {
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) throw new DomainError("Selecciona el archivo CSV de la hoja de datos.");
  if (f.size > MAX_BYTES) throw new DomainError("El archivo pesa más de 1 MB: revisa que sea la hoja de datos exportada como CSV.");
  if (!/\.csv$/i.test(f.name)) throw new DomainError("Sube el archivo en formato CSV (en la hoja: Archivo > Descargar > Valores separados por comas).");
  const parsed = parseSheet(await f.text());
  if (parsed.rows.length === 0) throw new DomainError(parsed.errors[0]?.message ?? "La hoja no tiene filas con datos.");
  return { fileName: f.name, ...parsed };
}

/** Paso 1: lee la hoja y muestra qué pasaría, SIN cambiar nada. */
export async function previewImportAction(_: DataState<Preview> | null, fd: FormData): Promise<DataState<Preview>> {
  return safeData(async () => {
    const actor = await requireActor();
    const { fileName, rows, errors } = await readSheet(fd);
    return { fileName, summary: summarize(await buildPlan(actor, rows)), rowsCount: rows.length, parseErrors: errors };
  });
}

/** Paso 2: aplica los cambios (vuelve a leer y a planear todo desde cero). */
export async function applyImportAction(_: DataState<ApplyResult> | null, fd: FormData): Promise<DataState<ApplyResult>> {
  return safeData(async () => {
    const actor = await requireActor();
    const { rows } = await readSheet(fd);
    const res = await applyImport(actor, rows);
    for (const p of ["/clientes", "/dashboard", "/servicios", "/integraciones", "/reportes", "/importar"]) revalidatePath(p);
    revalidatePath("/clientes/[slug]", "page");
    return res;
  });
}

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { parseCsv, detectDelimiter } from "@/server/modules/import/csv";
import { parseSheet, resolveSection, COLUMNS, type SheetRow } from "@/server/modules/import/sheet";
import { applyImport, buildPlan, isSensitive, platformFromText, snapshotsFromDb, summarize } from "@/server/modules/import/plan";
import { buildTemplate, templateCsv } from "@/server/modules/import/template";
import { serviceKeyFromText } from "@/server/modules/services/catalog";
import { upsertService, deliveredByService } from "@/server/modules/services/service";
import { ForbiddenError, DomainError } from "@/server/auth/actor";
import { actorFor, adminUserId } from "./helpers";

const NAME = "Cliente Prueba Importación";
const admin = async () => actorFor("ADMIN", [], await adminUserId());
const sys = <T,>(fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>) =>
  prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`; return fn(tx); });

async function cleanup() { await sys(async (tx) => { await tx.client.deleteMany({ where: { slug: "cliente-prueba-importacion" } }); }); }
let n = 0;
/** Cliente de prueba con un expediente a medias (vacíos, sin confirmar, confirmado, sensibles, duplicados por marca y sucursal). */
async function fixture() {
  return sys(async (tx) => {
    const c = await tx.client.create({ data: { slug: "cliente-prueba-importacion", tradeName: NAME, sector: "OTHER", brands: { create: [{ name: "Marca A", slug: "a" }, { name: "Marca B", slug: "b" }] } }, include: { brands: true } });
    const [a, b] = [c.brands.find((x) => x.name === "Marca A")!, c.brands.find((x) => x.name === "Marca B")!];
    const e = (category: string, field: string, extra: object = {}) => tx.kbEntry.create({ data: { clientId: c.id, category: category as never, field, status: "PENDIENTE_APROBACION", verificationType: "NINGUNA", ...extra } });
    await e("SERVICIOS", "Catálogo real de servicios");
    await e("PRECIOS", "Precios", { isSensitive: true });
    await e("DIRECCIONES", "Dirección publicada", { value: "Calle Falsa 123" });
    await e("EMPRESA", "Giro", { value: "Detailing", status: "PROPORCIONADO_POR_FOCUS", verificationType: "FOCUS" });
    await e("IDENTIDAD_MARCA", "Manual de identidad oficial", { brandId: a.id }); await e("IDENTIDAD_MARCA", "Manual de identidad oficial", { brandId: b.id });
    await e("CONTRATACION_FOCUS", "Paquetes contratados con FOCUS"); await e("CONTRATACION_FOCUS", "Cantidades mensuales de videos y diseños");
    await e("SUCURSALES", "Horario", { location: "Matriz" }); await e("SUCURSALES", "Horario", { location: "Norte" });
    await tx.socialAccount.create({ data: { clientId: c.id, platform: "INSTAGRAM", handle: "viejo", status: "PENDIENTE" } });
    return { id: c.id, a: a.id, b: b.id };
  });
}
const R = (o: Partial<SheetRow> & { section: string; field: string }): SheetRow => ({ row: ++n, client: NAME, brand: "", location: "", value: "", source: "", url: "", notes: "", ...o });
const entry = (id: string, field: string, extra: object = {}) => sys((tx) => tx.kbEntry.findFirstOrThrow({ where: { clientId: id, field, ...extra }, orderBy: { createdAt: "asc" } }));

beforeEach(async () => { await cleanup(); n = 0; });
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

describe("lectura de la hoja (CSV)", () => {
  it("lee comillas, saltos de línea dentro de celdas, BOM y los tres delimitadores", () => {
    expect(parseCsv('﻿a,b,c\r\n1,"dos, con coma","línea 1\nlínea 2"\r\n"con ""comillas""",,fin')).toEqual([["a", "b", "c"], ["1", "dos, con coma", "línea 1\nlínea 2"], ['con "comillas"', "", "fin"]]);
    expect(parseCsv("a;b;c\n1;2;3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(detectDelimiter('# nota, con coma\nCliente;Dato;Valor')).toBe(";"); // ignora las filas de instrucciones
  });
  it("encuentra el encabezado entre instrucciones, acepta columnas en otro orden y omite filas vacías", () => {
    const csv = ["# instrucciones, aquí", "# más", 'Valor,Dato,Cliente,Sección', "Sí,Giro,ACME,Empresa", ",,,", "", "7,Copys,ACME,Servicios contratados"].join("\n");
    const { rows, errors } = parseSheet(csv);
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.client, r.section, r.field, r.value])).toEqual([["ACME", "Empresa", "Giro", "Sí"], ["ACME", "Servicios contratados", "Copys", "7"]]);
  });
  it("rechaza archivos dañados o que no son la hoja", () => {
    expect(parseSheet("Cliente,Dato,Valor\nACME,Giro,Ca�fé").errors[0]!.message).toMatch(/UTF-8/);
    expect(parseSheet("nombre,edad\nAna,30").errors[0]!.message).toMatch(/encabezado/);
    expect(parseSheet("").rows).toEqual([]);
  });
  it("entiende secciones, servicios y redes escritos por una persona", () => {
    expect(resolveSection("Sucursales y horarios")).toEqual({ type: "kb", category: "SUCURSALES" });
    expect(resolveSection("PRECIOS")).toEqual({ type: "kb", category: "PRECIOS" });
    expect(resolveSection("  redes sociales ")).toEqual({ type: "redes" });
    expect(resolveSection("Servicios contratados")).toEqual({ type: "contratados" });
    expect(resolveSection("Inventada")).toBeNull();
    expect(serviceKeyFromText("Diseño gráfico")).toBe("DISENOS"); expect(serviceKeyFromText("posts")).toBe("PUBLICACIONES"); expect(serviceKeyFromText("CAMPAÑAS")).toBe("CAMPANAS"); expect(serviceKeyFromText("nada")).toBeNull();
    expect(platformFromText("Instagram")).toBe("INSTAGRAM"); expect(platformFromText("X (Twitter)")).toBe("X"); expect(platformFromText("MySpace")).toBeNull();
    expect(isSensitive("PRECIOS", "x")).toBe(true); expect(isSensitive("EMPRESA", "Tarifa de apertura")).toBe(true); expect(isSensitive("EMPRESA", "Giro")).toBe(false);
  });
});

describe("cargar datos del expediente", () => {
  it("llena vacíos como «proporcionado por FOCUS» y deja los sensibles pendientes de aprobación", async () => {
    const f = await fixture(), a = await admin();
    const res = await applyImport(a, [
      R({ section: "Servicios que ofrece", field: "Catálogo real de servicios", value: "Lavado, pulido y cerámico", source: "Dueño del negocio", url: "https://ejemplo.mx/servicios" }),
      R({ section: "Precios y tarifas", field: "Precios", value: "Cerámico $3,500" }),
      R({ section: "Empresa", field: "Tarifa de apertura", value: "$500" }), // no existe y parece precio: nace pendiente
      R({ section: "Empresa", field: "Años de experiencia", value: "10" }), // no existe: nace confirmado
    ]);
    expect(res).toMatchObject({ applied: 4, failed: [], errors: 0 });
    const cat = await entry(f.id, "Catálogo real de servicios");
    expect(cat).toMatchObject({ status: "PROPORCIONADO_POR_FOCUS", verificationType: "FOCUS", value: "Lavado, pulido y cerámico", source: "Dueño del negocio", sourceUrl: "https://ejemplo.mx/servicios" });
    expect(cat.approvedById).not.toBeNull();
    const events = await sys((tx) => tx.kbEntryEvent.findMany({ where: { entryId: cat.id } }));
    expect(events.map((x) => x.action).sort()).toEqual(["APROBADO", "EDITADO"]);
    expect(await entry(f.id, "Precios")).toMatchObject({ status: "PENDIENTE_APROBACION", value: "Cerámico $3,500", approvedById: null, isSensitive: true });
    expect(await entry(f.id, "Tarifa de apertura")).toMatchObject({ status: "PENDIENTE_APROBACION", isSensitive: true });
    expect(await entry(f.id, "Años de experiencia")).toMatchObject({ status: "PROPORCIONADO_POR_FOCUS", value: "10" });
  });

  it("un dato sin confirmar se confirma si coincide y se reemplaza si no; uno confirmado NUNCA se pisa (queda propuesta)", async () => {
    const f = await fixture(), a = await admin();
    await applyImport(a, [
      R({ section: "Direcciones", field: "Dirección publicada", value: " calle falsa 123 " }), // igual (sin importar mayúsculas ni espacios) → confirma
      R({ section: "Empresa", field: "Giro", value: "Lavado de autos" }), // confirmado y distinto → propuesta
    ]);
    expect(await entry(f.id, "Dirección publicada")).toMatchObject({ status: "PROPORCIONADO_POR_FOCUS", value: "Calle Falsa 123" });
    const original = await entry(f.id, "Giro", { status: "PROPORCIONADO_POR_FOCUS" });
    expect(original.value).toBe("Detailing"); // intacto
    const proposal = await entry(f.id, "Giro", { status: "PENDIENTE_APROBACION" });
    expect(proposal).toMatchObject({ value: "Lavado de autos", supersedesId: original.id, approvedById: null });
  });

  it("pide precisar cuando un dato existe varias veces (por marca o sucursal) y llena solo el correcto", async () => {
    const f = await fixture();
    const plan = await buildPlan(await admin(), [R({ section: "Identidad de marca", field: "Manual de identidad oficial", value: "https://drive/manual" }), R({ section: "Sucursales y horarios", field: "Horario", value: "9 a 18" })]);
    expect(plan.map((o) => o.kind)).toEqual(["error", "error"]);
    expect((plan[0] as { message: string }).message).toMatch(/unidad de marca o la sucursal/);
    await applyImport(await admin(), [
      R({ section: "Identidad de marca", field: "Manual de identidad oficial", brand: "Marca B", value: "https://drive/manual-b" }),
      R({ section: "Sucursales y horarios", field: "Horario", location: "Norte", value: "10 a 19" }),
    ]);
    const manuals = await sys((tx) => tx.kbEntry.findMany({ where: { clientId: f.id, field: "Manual de identidad oficial" } }));
    expect(manuals.find((m) => m.brandId === f.b)!.value).toBe("https://drive/manual-b");
    expect(manuals.find((m) => m.brandId === f.a)!.value).toBeNull();
    const horarios = await sys((tx) => tx.kbEntry.findMany({ where: { clientId: f.id, field: "Horario" } }));
    expect(horarios.find((h) => h.location === "Norte")!.value).toBe("10 a 19");
    expect(horarios.find((h) => h.location === "Matriz")!.value).toBeNull();
  });

  it("es repetible: cargar la misma hoja dos veces no duplica ni cambia nada la segunda vez", async () => {
    await fixture();
    const sheet = [
      R({ section: "Servicios que ofrece", field: "Catálogo real de servicios", value: "Lavado" }), R({ section: "Empresa", field: "Giro", value: "Otro giro distinto" }),
      R({ section: "Redes sociales", field: "Facebook", value: "Mi Página" }), R({ section: "Servicios contratados", field: "Copys", value: "8" }),
      R({ section: "Ficha del cliente", field: "Teléfono de contacto", value: "8112345678" }), R({ section: "Empresa", field: "Dato nuevo", value: "x" }),
    ];
    const first = await applyImport(await admin(), sheet);
    expect(first.applied).toBe(6);
    const second = await applyImport(await admin(), sheet.map((r) => ({ ...r, row: r.row + 100 })));
    // lo único que puede volver a «cambiar» es la propuesta de «Giro» (sigue distinta al dato confirmado), y no debe duplicarse
    const giros = await sys((tx) => tx.kbEntry.findMany({ where: { field: "Giro", client: { slug: "cliente-prueba-importacion" } } }));
    expect(giros.length).toBeLessThanOrEqual(3);
    expect(second.applied).toBeLessThanOrEqual(1);
    expect(second.failed).toEqual([]);
  });

  it("reporta filas con error sin cargarlas y sin frenar las demás", async () => {
    await fixture();
    const sheet = [
      R({ client: "Cliente Fantasma", section: "Empresa", field: "Giro", value: "x" }), R({ section: "Inventada", field: "Giro", value: "x" }), R({ section: "Empresa", field: "", value: "x" }),
      R({ section: "Empresa", field: "Con enlace malo", value: "x", url: "javascript:alert(1)" }), R({ section: "Empresa", field: "Marca mala", brand: "No existe", value: "x" }),
      R({ section: "Empresa", field: "Sin valor", value: "" }), R({ section: "Empresa", field: "Años", value: "10" }),
    ];
    const plan = await buildPlan(await admin(), sheet);
    expect(plan.filter((o) => o.kind === "error").map((o) => (o as { message: string }).message)).toEqual([
      expect.stringMatching(/«Cliente Fantasma» no existe/), expect.stringMatching(/Sección «Inventada»/), expect.stringMatching(/Falta el dato/), expect.stringMatching(/http/), expect.stringMatching(/«No existe»/),
    ]);
    const summary = summarize(plan);
    expect(summary.counts).toMatchObject({ error: 5, skip: 1, kb_create: 1 });
    expect(summary.totalChanges).toBe(1);
    expect((await applyImport(await admin(), sheet)).applied).toBe(1);
  });
});

describe("ficha, redes y servicios", () => {
  it("actualiza la ficha con validaciones (correo y fecha en dos formatos)", async () => {
    const f = await fixture();
    const plan = await buildPlan(await admin(), [
      R({ section: "Ficha del cliente", field: "Correo de contacto", value: "no-es-correo" }), R({ section: "Ficha del cliente", field: "Fecha de inicio con FOCUS", value: "31/02/2026" }),
      R({ section: "Ficha del cliente", field: "Color favorito", value: "azul" }),
    ]);
    expect(plan.map((o) => o.kind)).toEqual(["error", "error", "error"]);
    await applyImport(await admin(), [
      R({ section: "Ficha del cliente", field: "Razón social", value: "Prueba SA de CV" }), R({ section: "Ficha del cliente", field: "Contacto (nombre)", value: "Ana Pérez" }),
      R({ section: "Ficha del cliente", field: "Correo de contacto", value: "ana@prueba.mx" }), R({ section: "Ficha del cliente", field: "Fecha de inicio con FOCUS", value: "5/3/2026" }),
    ]);
    const c = await sys((tx) => tx.client.findUniqueOrThrow({ where: { id: f.id } }));
    expect(c).toMatchObject({ legalName: "Prueba SA de CV", contactName: "Ana Pérez", contactEmail: "ana@prueba.mx" });
    expect(c.startDate!.toISOString().slice(0, 10)).toBe("2026-03-05");
  });

  it("registra cuentas: crea nuevas, confirma una propuesta pendiente, y no duplica", async () => {
    const f = await fixture();
    const res = await applyImport(await admin(), [
      R({ section: "Redes sociales", field: "Instagram", value: "@Viejo" }), // la propuesta pendiente pasa a confirmada
      R({ section: "Redes sociales", field: "Facebook", value: "Mi Página Oficial", location: "Cuenta principal" }),
      R({ section: "Redes sociales", field: "TikTok", value: "https://www.tiktok.com/@miprueba" }),
      R({ section: "Redes sociales", field: "MySpace", value: "x" }), R({ section: "Redes sociales", field: "YouTube", value: "@" }),
    ]);
    expect(res).toMatchObject({ applied: 3, errors: 2 });
    const accs = await sys((tx) => tx.socialAccount.findMany({ where: { clientId: f.id }, orderBy: { platform: "asc" } }));
    expect(accs.map((x) => [x.platform, x.handle, x.status])).toEqual([["FACEBOOK", "mi página oficial", "CONFIRMADA"], ["INSTAGRAM", "viejo", "CONFIRMADA"], ["TIKTOK", "miprueba", "CONFIRMADA"]]);
    expect(accs.find((x) => x.platform === "TIKTOK")!.url).toBe("https://www.tiktok.com/@miprueba");
    expect((await applyImport(await admin(), [R({ section: "Redes sociales", field: "Instagram", value: "viejo" })])).applied).toBe(0);
  });

  it("guarda los servicios contratados, rechaza cantidades raras y resume el contrato en el expediente", async () => {
    const f = await fixture();
    const plan = await buildPlan(await admin(), [R({ section: "Servicios contratados", field: "Copys", value: "muchos" }), R({ section: "Servicios contratados", field: "Otro servicio", value: "2" }), R({ section: "Servicios contratados", field: "Mariachi", value: "1" })]);
    expect(plan.map((o) => o.kind)).toEqual(["error", "error", "error"]);
    const res = await applyImport(await admin(), [
      R({ section: "Servicios contratados", field: "Publicaciones en redes (posts, reels, historias)", value: "12" }), R({ section: "Servicios contratados", field: "Copys", value: "8 al mes" }),
      R({ section: "Servicios contratados", field: "Videos (grabación y edición)", value: "4" }), R({ section: "Servicios contratados", field: "Otro servicio", location: "Podcast", value: "2" }),
    ]);
    expect(res.applied).toBe(4);
    const rows = await sys((tx) => tx.clientService.findMany({ where: { clientId: f.id } }));
    expect(rows.map((r) => [r.serviceKey, r.label, r.monthlyQty]).sort()).toEqual([["COPYS", "", 8], ["OTRO", "Podcast", 2], ["PUBLICACIONES", "", 12], ["VIDEOS", "", 4]]);
    const paquetes = await entry(f.id, "Paquetes contratados con FOCUS");
    expect(paquetes).toMatchObject({ status: "PROPORCIONADO_POR_FOCUS", source: "Servicios contratados (sistema)" });
    expect(paquetes.value).toContain("Copys: 8 al mes"); expect(paquetes.value).toContain("Podcast: 2 al mes");
    expect((await entry(f.id, "Cantidades mensuales de videos y diseños")).value).toContain("4 al mes");
    // cambiar la cantidad actualiza la misma fila
    await applyImport(await admin(), [R({ section: "Servicios contratados", field: "Copys", value: "10" })]);
    expect((await sys((tx) => tx.clientService.findMany({ where: { clientId: f.id, serviceKey: "COPYS" } }))).map((r) => r.monthlyQty)).toEqual([10]);
  });

  it("los servicios medibles comparan lo entregado del mes", async () => {
    const f = await fixture();
    await upsertService(await admin(), { clientId: f.id, serviceKey: "COPYS", monthlyQty: 2 });
    await sys(async (tx) => {
      await tx.contentItem.createMany({ data: [{ clientId: f.id, kind: "COPY", title: "RPT-IMP a", body: "x", createdAt: new Date("2026-11-05T18:00:00Z") }, { clientId: f.id, kind: "COPY", title: "RPT-IMP b", body: "x", createdAt: new Date("2026-11-06T18:00:00Z") }, { clientId: f.id, kind: "GUION", title: "RPT-IMP c", body: "x", createdAt: new Date("2026-11-07T18:00:00Z") }] });
      await tx.contentCalendar.create({ data: { clientId: f.id, platform: "INSTAGRAM", status: "PUBLICADO", scheduledAt: new Date("2026-11-08T18:00:00Z"), title: "x" } });
    });
    const d = await sys((tx) => deliveredByService(tx, f.id, { from: new Date("2026-11-01T06:00:00Z"), to: new Date("2026-12-01T06:00:00Z") }));
    expect(d).toMatchObject({ COPYS: 2, GUIONES: 1, PUBLICACIONES: 1, PARRILLA: 0, VIDEOS: null, DISENOS: null, CAMPANAS: null });
    await expect(upsertService(await admin(), { clientId: f.id, serviceKey: "OTRO", monthlyQty: 1 })).rejects.toBeInstanceOf(DomainError);
  });
});

describe("permisos y plantilla", () => {
  it("solo los administradores pueden importar", async () => {
    const community = actorFor("COMMUNITY", [], await adminUserId());
    await expect(buildPlan(community, [])).rejects.toBeInstanceOf(ForbiddenError);
    await expect(applyImport(community, [])).rejects.toBeInstanceOf(ForbiddenError);
    await expect(snapshotsFromDb(community)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("la hoja CORTA solo trae las redes sociales, y subirla sin llenar no cambia nada", async () => {
    await fixture();
    const a = await admin();
    const parsed = parseSheet(templateCsv(buildTemplate(await snapshotsFromDb(a))));
    expect(parsed.errors).toEqual([]);
    const mine = parsed.rows.filter((r) => r.client === NAME);
    expect(mine.some((r) => r.section === "Redes sociales")).toBe(true);
    expect(mine.every((r) => r.section === "Redes sociales")).toBe(true);
    expect(mine.some((r) => r.field === "Razón social" || r.field === "Dirección publicada" || r.field === "Frase de marca")).toBe(false);
    expect(summarize(await buildPlan(a, parsed.rows)).totalChanges).toBe(0);
  });

  it("la plantilla trae a todos los clientes y subirla sin llenar NO cambia nada (ni confirma valores sin confirmar)", async () => {
    const f = await fixture();
    const a = await admin();
    const csv = templateCsv(buildTemplate(await snapshotsFromDb(a), true));
    expect(csv.startsWith('\uFEFF"# HOJA DE DATOS DE CLIENTES')).toBe(true);
    expect(csv).toContain("# EJEMPLO (no se carga)"); // la fila de ejemplo existe y se ignora al importar
    const parsed = parseSheet(csv);
    expect(parsed.errors).toEqual([]);
    expect(COLUMNS.every((c) => csv.includes(c))).toBe(true);
    const mine = parsed.rows.filter((r) => r.client === NAME);
    expect(mine.some((r) => r.section === "Ficha del cliente" && r.field === "Razón social")).toBe(true);
    expect(mine.some((r) => r.section === "Redes sociales" && r.field === "Instagram" && r.notes.includes("Propuesta pendiente: @viejo"))).toBe(true);
    expect(mine.some((r) => r.section === "Servicios contratados" && r.field === "Copys")).toBe(true);
    const dir = mine.find((r) => r.field === "Dirección publicada")!;
    expect(dir.value).toBe(""); expect(dir.notes).toContain("Valor actual sin confirmar: «Calle Falsa 123»"); // el valor sin confirmar va en Notas, no en Valor
    expect(mine.some((r) => r.field === "Giro")).toBe(false); // lo ya confirmado no se vuelve a pedir
    expect(mine.filter((r) => r.field === "Paquetes contratados con FOCUS")).toHaveLength(0); // ahora sale de «Servicios contratados»
    const plan = await buildPlan(a, parsed.rows);
    const summary = summarize(plan);
    expect(summary.errors).toEqual([]);
    expect(summary.totalChanges).toBe(0);
    expect((await entry(f.id, "Dirección publicada")).status).toBe("PENDIENTE_APROBACION");
  });
});

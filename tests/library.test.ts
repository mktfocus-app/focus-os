import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { runCommand, getRun } from "@/server/ai/orchestrator";
import { MAX_FILE_BYTES, contentDisposition, detectFile, safeName } from "@/server/modules/library/files";
import { addLinkAsset, deleteAsset, getAssetFile, libraryUsage, listAssets, uploadAsset } from "@/server/modules/library/service";
import type { LlmClient, LlmResponse } from "@/server/ai/llm";
import { DomainError, ForbiddenError, NotFoundError } from "@/server/auth/actor";
import { actorFor, adminUserId, clientId } from "./helpers";

const admin = async () => actorFor("ADMIN", [], await adminUserId());
async function cleanup() {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.creativeAsset.deleteMany({}); await tx.agentRun.deleteMany({});
    await tx.activityLog.deleteMany({ where: { action: { not: { startsWith: "auth." } } } });
  });
  delete process.env.LIBRARY_MAX_CLIENT_MB;
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

const bytes = (...parts: (number[] | string)[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...Buffer.from(p, "latin1")] : p)));
const PNG = (extra = 20) => bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], new Array(extra).fill(0).map((_, i) => i));
const PDF = () => bytes("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");

describe("validación de archivos por contenido", () => {
  it("acepta archivos reales cuya extensión coincide con su contenido", () => {
    expect(detectFile(PNG(), "logo.png")).toMatchObject({ mime: "image/png", inline: true });
    expect(detectFile(bytes([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), "foto.JPG")).toMatchObject({ mime: "image/jpeg", inline: true });
    expect(detectFile(bytes("GIF89a", [1, 2]), "a.gif")?.mime).toBe("image/gif");
    expect(detectFile(bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 "), "a.webp")?.mime).toBe("image/webp");
    expect(detectFile(PDF(), "contrato.pdf")).toMatchObject({ mime: "application/pdf", inline: false });
    expect(detectFile(bytes([0x50, 0x4b, 3, 4], "....word/document.xml"), "brief.docx")?.ext).toBe("docx");
    expect(detectFile(bytes([0x50, 0x4b, 3, 4], "....xl/workbook.xml"), "datos.xlsx")?.ext).toBe("xlsx");
    expect(detectFile(Buffer.from("título,ñandú\n1,2", "utf8"), "datos.csv")?.mime).toMatch(/text\/csv/);
  });
  it("rechaza disfraces: extensión que no coincide, SVG, HTML, ejecutables y binarios como texto", () => {
    expect(detectFile(PDF(), "logo.png")).toBeNull();
    expect(detectFile(PNG(), "contrato.pdf")).toBeNull();
    expect(detectFile(bytes("MZ", [0x90, 0, 3, 0]), "logo.png")).toBeNull();
    expect(detectFile(bytes("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"), "logo.svg")).toBeNull();
    expect(detectFile(bytes("<html><script>alert(1)</script></html>"), "pagina.html")).toBeNull();
    expect(detectFile(bytes("<html><script>alert(1)</script></html>"), "imagen.png")).toBeNull();
    expect(detectFile(bytes([0x50, 0x4b, 3, 4], "....nada"), "falso.docx")).toBeNull(); // zip sin estructura de Word
    expect(detectFile(bytes("hola", [0, 1, 2]), "notas.txt")).toBeNull();
    expect(detectFile(Uint8Array.from([0xff, 0xfe, 0xfd, 0xfa]), "notas.txt")).toBeNull();
    expect(detectFile(new Uint8Array(0), "vacio.png")).toBeNull();
  });
  it("nombres seguros y cabecera de descarga correcta", () => {
    expect(safeName("../../etc/pas\"swd<>.png")).toBe("passwd.png");
    expect(safeName("C:\\Users\\x\\foto.jpg")).toBe("foto.jpg");
    expect(contentDisposition("attachment", "Logo ñandú.png")).toMatch(/^attachment; filename="Logo _and_.png"; filename\*=UTF-8''Logo%20%C3%B1and%C3%BA\.png$/);
  });
});

describe("biblioteca", () => {
  it("sube, versiona, lista, descarga los mismos bytes y elimina (solo quien tiene library:delete)", async () => {
    const a = await admin();
    const cid = await clientId("balanc");
    const original = PNG(50);
    const v1 = await uploadAsset(a, { clientId: cid, kind: "LOGO", description: "Logo principal" }, { filename: "logo.png", bytes: original });
    const v2 = await uploadAsset(a, { clientId: cid, kind: "LOGO" }, { filename: "logo.png", bytes: PNG(60) });
    expect([v1.version, v2.version]).toEqual([1, 2]);
    expect(v1).toMatchObject({ mimeType: "image/png", sizeBytes: original.length, storagePath: "db" });
    expect(v1.sha256).toHaveLength(64);
    const got = await getAssetFile(a, v1.id);
    expect(Buffer.compare(got.data, Buffer.from(original))).toBe(0);
    expect((await listAssets(a, { clientId: cid })).map((x) => x.version).sort()).toEqual([1, 2]);
    expect((await libraryUsage(a)).get(cid)).toMatchObject({ files: 2 });
    const community = actorFor("COMMUNITY", [cid], await adminUserId());
    await expect(deleteAsset(community, v1.id)).rejects.toBeInstanceOf(ForbiddenError);
    await deleteAsset(a, v1.id);
    await expect(getAssetFile(a, v1.id)).rejects.toBeInstanceOf(NotFoundError);
    const blobs = await prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`; return tx.creativeAssetBlob.count(); });
    expect(blobs).toBe(1); // el archivo se borró en cascada
  });

  it("límites: archivo de más de 10 MB, cuota por cliente, logo que no es imagen, video como archivo", async () => {
    const a = await admin();
    const cid = await clientId("balanc");
    await expect(uploadAsset(a, { clientId: cid, kind: "DOCUMENTO" }, { filename: "grande.pdf", bytes: bytes("%PDF-", new Array(MAX_FILE_BYTES).fill(1)) })).rejects.toThrow(/máximo es 10/);
    await expect(uploadAsset(a, { clientId: cid, kind: "LOGO" }, { filename: "contrato.pdf", bytes: PDF() })).rejects.toThrow(/imagen/);
    await expect(uploadAsset(a, { clientId: cid, kind: "VIDEO" }, { filename: "a.png", bytes: PNG() })).rejects.toThrow(/enlace/);
    process.env.LIBRARY_MAX_CLIENT_MB = "1";
    const big = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], new Array(600_000).fill(7));
    await uploadAsset(a, { clientId: cid, kind: "IMAGEN" }, { filename: "uno.png", bytes: big });
    await expect(uploadAsset(a, { clientId: cid, kind: "IMAGEN" }, { filename: "dos.png", bytes: big })).rejects.toThrow(/límite/);
  });

  it("enlaces: solo http(s); no guardan archivo", async () => {
    const a = await admin();
    const cid = await clientId("balanc");
    const l = await addLinkAsset(a, { clientId: cid, kind: "VIDEO", name: "Reel de lanzamiento", url: "https://www.youtube.com/watch?v=abc" });
    expect(l).toMatchObject({ storagePath: "link", sizeBytes: 0, url: "https://www.youtube.com/watch?v=abc" });
    await expect(getAssetFile(a, l.id)).rejects.toBeInstanceOf(NotFoundError); // no hay archivo que descargar
    await expect(addLinkAsset(a, { clientId: cid, kind: "VIDEO", name: "Malo", url: "javascript:alert(1)" })).rejects.toThrow(/http/);
    await expect(addLinkAsset(a, { clientId: cid, kind: "VIDEO", name: "Malo", url: "file:///etc/passwd" })).rejects.toThrow(/http/);
  });

  it("aislamiento: quien no tiene acceso al cliente no lo ve, no sube y no descarga", async () => {
    const a = await admin();
    const cid = await clientId("balanc");
    const asset = await uploadAsset(a, { clientId: cid, kind: "IMAGEN" }, { filename: "foto.png", bytes: PNG() });
    const other = actorFor("COMMUNITY", [await clientId("power-flag-elite")], await adminUserId());
    expect(await listAssets(other)).toHaveLength(0);
    await expect(getAssetFile(other, asset.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(uploadAsset(other, { clientId: cid, kind: "IMAGEN" }, { filename: "x.png", bytes: PNG() })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getAssetFile(a, "no-es-un-uuid")).rejects.toBeInstanceOf(NotFoundError);
    await expect(uploadAsset(other, { clientId: await clientId("power-flag-elite"), kind: "OTRO" }, { filename: "script.exe", bytes: bytes("MZ") })).rejects.toBeInstanceOf(DomainError);
  });

  it("los agentes solo ven nombres y metadatos (list_library), nunca el contenido", async () => {
    const a = await admin();
    const cid = await clientId("balanc");
    await uploadAsset(a, { clientId: cid, kind: "LOGO", description: "Logo en azul" }, { filename: "logo-balanc.png", bytes: PNG() });
    let seen = "";
    const replies: LlmResponse[] = [
      { content: [{ type: "tool_use", id: "t1", name: "list_library", input: {} }], stopReason: "tool_use", model: "m", inputTokens: 1, outputTokens: 1 },
      { content: [{ type: "text", text: "listo" }], stopReason: "end_turn", model: "m", inputTokens: 1, outputTokens: 1 },
    ];
    let i = 0;
    const llm: LlmClient = { async complete(req) { const last = req.messages.at(-1); if (last && Array.isArray(last.content)) seen = JSON.stringify(last.content); return replies[Math.min(i++, 1)]!; } };
    const r = await runCommand(a, { instruction: "Prepara un brief de diseño con el logo", clientId: cid, agentKey: "produccion" }, { llm });
    expect(r.status).toBe("COMPLETED");
    expect(seen).toMatch(/logo-balanc\.png/);
    expect(seen).not.toMatch(/sha256|data|bytes/i);
    expect((await getRun(a, r.runId)).toolCalls[0]).toMatchObject({ tool: "list_library", ok: true });
    // Administrativo no tiene la herramienta
    i = 0;
    const r2 = await runCommand(a, { instruction: "Revisa la biblioteca", clientId: cid, agentKey: "administrativo" }, { llm });
    expect((await getRun(a, r2.runId)).toolCalls[0]!.error).toMatch(/no está disponible/);
  });
});

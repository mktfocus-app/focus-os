/**
 * Validación de archivos subidos. Se confía en el CONTENIDO (bytes iniciales), nunca en el tipo que declara el navegador:
 * la extensión debe coincidir con lo que realmente es el archivo. No se aceptan SVG, HTML, scripts ni ejecutables.
 */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const maxClientBytes = () => Math.max(1, Number(process.env.LIBRARY_MAX_CLIENT_MB) || 100) * 1024 * 1024;

export type Detected = { mime: string; ext: string; /** true = se puede mostrar en el navegador (solo imágenes verificadas) */ inline: boolean };

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const has = (b: Uint8Array, text: string) => Buffer.from(b.buffer, b.byteOffset, b.byteLength).includes(text);

const OOXML: Record<string, { mime: string; folder: string }> = {
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", folder: "word/" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", folder: "xl/" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", folder: "ppt/" },
};

export const extensionOf = (filename: string) => (filename.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1] ?? "");

export function detectFile(bytes: Uint8Array, filename: string): Detected | null {
  const ext = extensionOf(filename);
  if (bytes.length === 0) return null;
  if (ext === "png" && startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext, inline: true };
  if ((ext === "jpg" || ext === "jpeg") && startsWith(bytes, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext, inline: true };
  if (ext === "gif" && (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a")) return { mime: "image/gif", ext, inline: true };
  if (ext === "webp" && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return { mime: "image/webp", ext, inline: true };
  if (ext === "pdf" && ascii(bytes, 0, 5) === "%PDF-") return { mime: "application/pdf", ext, inline: false };
  if (ext in OOXML && startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && has(bytes, OOXML[ext]!.folder)) return { mime: OOXML[ext]!.mime, ext, inline: false };
  if (ext === "txt" || ext === "csv") {
    if (bytes.subarray(0, 8192).includes(0)) return null; // binario disfrazado de texto
    try { new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return null; }
    return { mime: ext === "csv" ? "text/csv; charset=utf-8" : "text/plain; charset=utf-8", ext, inline: false };
  }
  return null;
}

/** Nombre seguro para guardar y mostrar: sin rutas, sin caracteres de control. */
export function safeName(filename: string) {
  const base = filename.split(/[\\/]/).pop() ?? "archivo";
  return base.replace(/[\u0000-\u001f\u007f"<>:*?|]/g, "").replace(/\s+/g, " ").trim().slice(0, 120) || "archivo";
}

/** Cabecera Content-Disposition con respaldo ASCII y nombre UTF-8 (RFC 5987). */
export function contentDisposition(kind: "inline" | "attachment", name: string) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export const humanSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

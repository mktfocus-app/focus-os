import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DomainError } from "./actor";

/**
 * Cifrado AES-256-GCM para secretos guardados en la base de datos (p. ej. el secreto de la verificación en dos pasos).
 * La clave maestra vive solo en la variable de entorno ENCRYPTION_KEY (32 bytes en base64); nunca en la base de datos.
 * Formato: v1.<iv>.<tag>.<texto cifrado>, todo en base64url. GCM detecta cualquier alteración.
 */
function key(): Buffer {
  const k = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new DomainError("Falta configurar ENCRYPTION_KEY en el servidor (32 bytes en base64), necesaria para guardar secretos de forma segura.");
  return k;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function decryptSecret(boxed: string): string {
  const [v, iv, tag, ct] = boxed.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Formato de secreto inválido.");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

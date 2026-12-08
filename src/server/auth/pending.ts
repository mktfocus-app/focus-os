import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Pase temporal entre «contraseña correcta» y «código de verificación». Va firmado (HMAC-SHA256 con SESSION_SECRET) y vence
 * en 5 minutos. No es una sesión: por sí solo no da acceso a nada, solo permite intentar el código.
 */
export const PENDING_COOKIE = "focus_2fa";
export const PENDING_TTL_MS = 5 * 60 * 1000;

function sign(payload: string) {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET no está configurado.");
  return createHmac("sha256", `pending-2fa:${s}`).update(payload).digest("base64url");
}

export function signPending(userId: string, nowMs = Date.now()): string {
  const payload = `${userId}.${nowMs + PENDING_TTL_MS}.${randomBytes(8).toString("base64url")}`;
  return `${payload}.${sign(payload)}`;
}

export function readPending(token: string | undefined | null, nowMs = Date.now()): string | null {
  if (!token) return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const payload = token.slice(0, i), sig = token.slice(i + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [userId, exp] = payload.split(".");
  if (!userId || !exp || Number(exp) <= nowMs) return null;
  return userId;
}

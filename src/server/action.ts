import "server-only";
import { ZodError } from "zod";
import { DomainError, ForbiddenError, NotFoundError } from "./auth/actor";

export type ActionState = { ok: boolean; error?: string; message?: string; nonce?: number } | null;

/** Convierte excepciones del dominio en mensajes seguros para el usuario; el resto se registra sin exponer detalles. */
export async function safe(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const message = await fn();
    return { ok: true, message: message ?? undefined, nonce: Date.now() };
  } catch (e) {
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Datos inválidos", nonce: Date.now() };
    if (e instanceof DomainError || e instanceof ForbiddenError || e instanceof NotFoundError) return { ok: false, error: e.message, nonce: Date.now() };
    // Next usa excepciones para redirect()/notFound(): se propagan.
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error("[action]", e);
    return { ok: false, error: "Ocurrió un error inesperado. Inténtalo de nuevo.", nonce: Date.now() };
  }
}

export const formObject = (fd: FormData) => {
  const o: Record<string, unknown> = {};
  for (const k of new Set(fd.keys())) {
    if (k.startsWith("$ACTION")) continue;
    const all = fd.getAll(k);
    o[k] = all.length > 1 || k.endsWith("[]") ? all : all[0];
  }
  return o;
};

export type DataState<T> = { ok: true; data: T; nonce: number } | { ok: false; error: string; nonce: number } | null;
/** Igual que `safe`, pero devuelve datos (p. ej. los códigos de respaldo, que se muestran una sola vez). Sin estado compartido. */
export async function safeData<T>(fn: () => Promise<T>): Promise<DataState<T>> {
  let data: T | undefined;
  let done = false;
  const r = await safe(async () => { data = await fn(); done = true; });
  return r?.ok && done ? { ok: true, data: data as T, nonce: Date.now() } : { ok: false, error: r?.error ?? "Ocurrió un error inesperado.", nonce: Date.now() };
}

import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError, ForbiddenError, NotFoundError } from "./auth/actor";

/** Traduce errores del dominio a respuestas HTTP seguras (sin exponer detalles internos). */
export function httpError(e: unknown) {
  if (e instanceof ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
  if (e instanceof DomainError) return NextResponse.json({ error: e.message }, { status: 400 });
  if (e instanceof ForbiddenError) return NextResponse.json({ error: e.message }, { status: 403 });
  if (e instanceof NotFoundError) return NextResponse.json({ error: e.message }, { status: 404 });
  console.error("[biblioteca]", e);
  return NextResponse.json({ error: "Ocurrió un error inesperado." }, { status: 500 });
}

import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { __prisma?: PrismaClient };

/** Cliente Prisma con el rol de aplicación (focus_app, sujeto a RLS). Solo usar desde el servidor. */
export const prisma: PrismaClient =
  g.__prisma ?? new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });

if (process.env.NODE_ENV !== "production") g.__prisma = prisma;

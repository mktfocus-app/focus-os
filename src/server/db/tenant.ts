import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./client";

/**
 * Contexto de aislamiento. Se traduce en variables de sesión de PostgreSQL (solo durante la transacción)
 * que las políticas RLS de la migración 0002 leen. Sin contexto => la BD devuelve cero filas.
 */
export type TenantContext = {
  /** true = acceso a todos los clientes y a datos globales de la agencia. */
  unrestricted: boolean;
  /** Clientes autorizados cuando unrestricted=false. */
  clientIds: string[];
};

export type Tx = Prisma.TransactionClient;

export async function withTenant<T>(
  ctx: TenantContext,
  fn: (tx: Tx) => Promise<T>,
  db: PrismaClient = prisma,
): Promise<T> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.is_admin', ${ctx.unrestricted ? "on" : "off"}, true)`;
      await tx.$executeRaw`SELECT set_config('app.client_ids', ${ctx.clientIds.join(",")}, true)`;
      return fn(tx);
    },
    { timeout: 20000 },
  );
}

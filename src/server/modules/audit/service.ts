import type { Prisma } from "@prisma/client";
import { prisma } from "../../db/client";
import type { Tx } from "../../db/tenant";

export type ActivityInput = {
  actorId?: string | null;
  clientId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
  ip?: string | null;
};

/**
 * Registra actividad. Con `tx` participa en la transacción del llamante (y respeta RLS);
 * sin `tx` solo se permiten eventos globales (clientId nulo) como login — se escriben con contexto no restringido.
 */
export async function recordActivity(tx: Tx | null, input: ActivityInput): Promise<void> {
  const data = {
    actorId: input.actorId ?? null,
    clientId: input.clientId ?? null,
    action: input.action,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    metadata: input.metadata ?? undefined,
    ip: input.ip ?? null,
  };
  if (tx) {
    await tx.activityLog.create({ data });
    return;
  }
  await prisma.$transaction(async (t) => {
    await t.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await t.activityLog.create({ data });
  });
}

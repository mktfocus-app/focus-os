import { prisma } from "../db/client";
import { runScheduledChecks } from "../modules/automations/engine";

const EVERY_MS = 15 * 60 * 1000;
const LOCK_ID = 727_001;

/**
 * Revisión periódica dentro del propio servidor (sin Redis ni procesos aparte). Con varias réplicas, un candado de
 * PostgreSQL asegura que solo una haga la revisión; además cada evento es idempotente (una ejecución por regla + evento).
 */
export async function schedulerTick() {
  try {
    await prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(${LOCK_ID}) AS locked`;
      if (!row?.locked) return;
      await runScheduledChecks();
    }, { timeout: 120_000 });
  } catch (e) {
    console.error("[automations-scheduler]", e);
  }
}

export function startScheduler() {
  const first = setTimeout(schedulerTick, 60_000);
  const timer = setInterval(schedulerTick, EVERY_MS);
  first.unref?.(); timer.unref?.();
}

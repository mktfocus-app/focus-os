import { prisma } from "../db/client";
import { DomainError } from "./actor";

export const FAIL_WINDOW_MS = 15 * 60 * 1000;
export const maxIpFailures = () => Math.max(3, Number(process.env.LOGIN_IP_MAX_FAILURES) || 20);
/** Acciones de la bitácora que cuentan como intento fallido de acceso. */
export const FAILURE_ACTIONS = ["auth.login_failed", "auth.2fa_failed"];

/**
 * Límite por conexión (IP): complementa el bloqueo por cuenta. Frena que alguien pruebe muchas contraseñas contra muchos
 * correos desde el mismo lugar. Cuenta los intentos fallidos de los últimos 15 minutos en la bitácora de actividad.
 * Si no se puede determinar la IP, no se limita (el bloqueo por cuenta sigue activo).
 */
export async function assertIpAllowed(ip: string | null) {
  if (!ip) return;
  const failures = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    return tx.activityLog.count({ where: { action: { in: FAILURE_ACTIONS }, ip, createdAt: { gte: new Date(Date.now() - FAIL_WINDOW_MS) } } });
  });
  if (failures >= maxIpFailures()) throw new DomainError("Demasiados intentos fallidos desde esta conexión. Espera 15 minutos e inténtalo de nuevo.");
}

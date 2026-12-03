import { prisma } from "../db/client";
import { dummyHash, hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "./password";
import { createSession, revokeAllUserSessions } from "./session";
import { DomainError } from "./actor";
import { recordActivity } from "../modules/audit/service";

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;

export async function login(emailRaw: string, password: string, meta: { ip?: string | null; userAgent?: string | null }) {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  const generic = new DomainError("Correo o contraseña incorrectos.");

  if (!user) {
    await verifyPassword(password, await dummyHash());
    throw generic;
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new DomainError("Cuenta bloqueada temporalmente por intentos fallidos. Inténtalo más tarde.");
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok || !user.isActive) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MS) : null },
    });
    await recordActivity(null, { actorId: user.id, action: "auth.login_failed", ip: meta.ip, metadata: { failed } });
    throw generic;
  }
  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  const session = await createSession(user.id, meta);
  await recordActivity(null, { actorId: user.id, action: "auth.login", ip: meta.ip });
  return session;
}

export async function changePassword(userId: string, current: string, next: string, keepTokenHash?: string) {
  if (next.length < MIN_PASSWORD_LENGTH) throw new DomainError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(current, user.passwordHash))) throw new DomainError("La contraseña actual no es correcta.");
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } });
  await revokeAllUserSessions(userId, keepTokenHash);
  await recordActivity(null, { actorId: userId, action: "auth.password_changed" });
}

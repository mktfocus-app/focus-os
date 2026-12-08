import { prisma } from "../db/client";
import { dummyHash, hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "./password";
import { createSession, revokeAllUserSessions } from "./session";
import { DomainError } from "./actor";
import { recordActivity } from "../modules/audit/service";
import { assertIpAllowed } from "./rate-limit";
import { readPending, signPending, PENDING_TTL_MS } from "./pending";
import { verifyLoginCode } from "./two-factor";

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;

type Meta = { ip?: string | null; userAgent?: string | null };
/** Resultado del inicio de sesión: una sesión, o —si la cuenta tiene verificación en dos pasos— un pase temporal para pedir el código. */
export type LoginResult = { kind: "session"; token: string; expiresAt: Date } | { kind: "2fa"; pending: string; pendingExpiresAt: Date };

async function registerFailure(userId: string, failedBefore: number, action: string, meta: Meta) {
  const failed = failedBefore + 1;
  await prisma.user.update({ where: { id: userId }, data: { failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MS) : null } });
  await recordActivity(null, { actorId: userId, action, ip: meta.ip, metadata: { failed } });
}

export async function login(emailRaw: string, password: string, meta: Meta): Promise<LoginResult> {
  await assertIpAllowed(meta.ip ?? null);
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  const generic = new DomainError("Correo o contraseña incorrectos.");

  if (!user) {
    await verifyPassword(password, await dummyHash());
    // También se registran los intentos con correos que no existen: cuentan para el límite por conexión.
    await recordActivity(null, { action: "auth.login_failed", ip: meta.ip, metadata: { unknown: true } });
    throw generic;
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new DomainError("Cuenta bloqueada temporalmente por intentos fallidos. Inténtalo más tarde.");
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok || !user.isActive) {
    await registerFailure(user.id, user.failedLogins, "auth.login_failed", meta);
    throw generic;
  }
  // Con verificación en dos pasos, la contraseña sola no abre sesión. El contador de fallos NO se reinicia aquí:
  // quien conozca la contraseña no puede reiniciarlo para seguir probando códigos.
  if (user.totpEnabledAt) return { kind: "2fa", pending: signPending(user.id), pendingExpiresAt: new Date(Date.now() + PENDING_TTL_MS) };
  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  const session = await createSession(user.id, meta);
  await recordActivity(null, { actorId: user.id, action: "auth.login", ip: meta.ip });
  return { kind: "session", ...session };
}

/** Segundo paso: valida el código (autenticador o de respaldo) contra el pase temporal y abre la sesión. */
export async function completeTwoFactorLogin(pendingToken: string | undefined, code: string, meta: Meta) {
  await assertIpAllowed(meta.ip ?? null);
  const expired = new DomainError("La verificación expiró. Vuelve a iniciar sesión.");
  const userId = readPending(pendingToken);
  if (!userId) throw expired;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive || !user.totpEnabledAt) throw expired;
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) throw new DomainError("Cuenta bloqueada temporalmente por intentos fallidos. Inténtalo más tarde.");
  const method = await verifyLoginCode(user, code);
  if (!method) {
    await registerFailure(user.id, user.failedLogins, "auth.2fa_failed", meta);
    throw new DomainError("Código incorrecto.");
  }
  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  const session = await createSession(user.id, meta);
  await recordActivity(null, { actorId: user.id, action: "auth.login", ip: meta.ip, metadata: { twoFactor: method } });
  if (method === "recovery") {
    await prisma.notification.create({ data: { userId: user.id, title: "Usaste un código de respaldo para entrar", body: "Cada código sirve una sola vez. Si no fuiste tú, cambia tu contraseña. Puedes generar códigos nuevos en Configuración.", href: "/configuracion" } });
  }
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

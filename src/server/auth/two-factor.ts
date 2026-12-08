import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../db/client";
import { assertCan, DomainError, type Actor } from "./actor";
import { verifyPassword } from "./password";
import { revokeAllUserSessions } from "./session";
import { decryptSecret, encryptSecret } from "./secret-box";
import { newTotpSecret, otpauthUrl, verifyTotp } from "./totp";
import { recordActivity } from "../modules/audit/service";

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin O/0/I/1 para evitar confusiones al copiar
const RECOVERY_COUNT = 10;
const REQUIRE_KEY = "security.require_2fa";

const normalize = (c: string) => c.replace(/[\s-]/g, "").toUpperCase();
const hashRecovery = (c: string) => createHash("sha256").update(normalize(c)).digest("hex");

function newRecoveryCodes(): { plain: string[]; hashes: string[] } {
  const plain = Array.from({ length: RECOVERY_COUNT }, () => {
    const b = randomBytes(10);
    const raw = Array.from(b, (x) => RECOVERY_ALPHABET[x % RECOVERY_ALPHABET.length]).join("");
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { plain, hashes: plain.map(hashRecovery) };
}

/** Paso 1 de la activación: genera el secreto (cifrado) y devuelve lo necesario para el código QR. Aún NO queda activa. */
export async function beginTwoFactorSetup(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.totpEnabledAt) throw new DomainError("La verificación en dos pasos ya está activa.");
  const secret = newTotpSecret();
  await prisma.user.update({ where: { id: userId }, data: { totpSecretEnc: encryptSecret(secret), totpLastStep: null } });
  return { secret, otpauth: otpauthUrl(user.email, secret) };
}

/** Datos de una activación pendiente (para volver a mostrar el QR si recargan la página). */
export async function pendingTwoFactorSetup(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.totpEnabledAt || !user.totpSecretEnc) return null;
  const secret = decryptSecret(user.totpSecretEnc);
  return { secret, otpauth: otpauthUrl(user.email, secret) };
}

/** Paso 2: confirma con un código de la app. Activa y entrega los códigos de respaldo (se muestran una sola vez). */
export async function confirmTwoFactorSetup(userId: string, code: string): Promise<string[]> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.totpEnabledAt) throw new DomainError("La verificación en dos pasos ya está activa.");
  if (!user.totpSecretEnc) throw new DomainError("Primero inicia la activación.");
  const step = verifyTotp(decryptSecret(user.totpSecretEnc), normalize(code));
  if (step === null) throw new DomainError("El código no es correcto. Revisa que el reloj de tu teléfono esté en hora e inténtalo de nuevo.");
  const rec = newRecoveryCodes();
  await prisma.user.update({ where: { id: userId }, data: { totpEnabledAt: new Date(), totpLastStep: step, recoveryCodeHashes: rec.hashes } });
  await recordActivity(null, { actorId: userId, action: "auth.2fa_enabled" });
  return rec.plain;
}

/**
 * Valida un código al iniciar sesión: del autenticador (6 dígitos, una sola vez) o uno de respaldo (se consume).
 * Ambas comprobaciones son atómicas en la base de datos, así que un mismo código no puede usarse dos veces ni en paralelo.
 */
export async function verifyLoginCode(user: { id: string; totpSecretEnc: string | null; totpLastStep: number | null }, input: string): Promise<"totp" | "recovery" | null> {
  const clean = normalize(input);
  if (/^\d{6}$/.test(clean) && user.totpSecretEnc) {
    const step = verifyTotp(decryptSecret(user.totpSecretEnc), clean, { lastStep: user.totpLastStep });
    if (step === null) return null;
    const n = await prisma.$executeRaw`UPDATE users SET "totpLastStep" = ${step} WHERE id = ${user.id}::uuid AND ("totpLastStep" IS NULL OR "totpLastStep" < ${step})`;
    return n === 1 ? "totp" : null;
  }
  if (/^[A-Z0-9]{10}$/.test(clean)) {
    const h = hashRecovery(clean);
    const n = await prisma.$executeRaw`UPDATE users SET "recoveryCodeHashes" = array_remove("recoveryCodeHashes", ${h}) WHERE id = ${user.id}::uuid AND ${h} = ANY("recoveryCodeHashes")`;
    return n === 1 ? "recovery" : null;
  }
  return null;
}

/** Desactivar exige la contraseña Y un código válido: una sesión robada no basta para quitar la protección. */
export async function disableTwoFactor(userId: string, password: string, code: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.totpEnabledAt) throw new DomainError("La verificación en dos pasos no está activa.");
  if (!(await verifyPassword(password, user.passwordHash))) throw new DomainError("La contraseña no es correcta.");
  if (!(await verifyLoginCode(user, code))) throw new DomainError("El código no es correcto.");
  await prisma.user.update({ where: { id: userId }, data: { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null, recoveryCodeHashes: [] } });
  await recordActivity(null, { actorId: userId, action: "auth.2fa_disabled" });
}

export async function regenerateRecoveryCodes(userId: string, password: string): Promise<string[]> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.totpEnabledAt) throw new DomainError("La verificación en dos pasos no está activa.");
  if (!(await verifyPassword(password, user.passwordHash))) throw new DomainError("La contraseña no es correcta.");
  const rec = newRecoveryCodes();
  await prisma.user.update({ where: { id: userId }, data: { recoveryCodeHashes: rec.hashes } });
  await recordActivity(null, { actorId: userId, action: "auth.2fa_recovery_regenerated" });
  return rec.plain;
}

/** Para quien perdió su teléfono y sus códigos: un administrador restablece la verificación y se cierran todas sus sesiones. */
export async function adminResetTwoFactor(actor: Actor, targetUserId: string) {
  assertCan(actor, "users:write");
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new DomainError("Usuario no encontrado.");
  await prisma.user.update({ where: { id: targetUserId }, data: { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null, recoveryCodeHashes: [] } });
  await revokeAllUserSessions(targetUserId);
  await recordActivity(null, { actorId: actor.userId, action: "auth.2fa_reset", metadata: { targetUserId }, ip: actor.ip });
}

/** Política: exigir la verificación en dos pasos a todo el equipo. Solo se puede activar si quien lo hace ya la tiene. */
export async function isTwoFactorRequired() {
  const s = await prisma.systemSetting.findUnique({ where: { key: REQUIRE_KEY } });
  return s?.value === true;
}
export async function setTwoFactorRequired(actor: Actor, required: boolean) {
  assertCan(actor, "users:write");
  if (required) {
    const me = await prisma.user.findUniqueOrThrow({ where: { id: actor.userId } });
    if (!me.totpEnabledAt) throw new DomainError("Primero activa tu propia verificación en dos pasos; si no, te quedarías fuera.");
  }
  await prisma.systemSetting.upsert({ where: { key: REQUIRE_KEY }, update: { value: required, updatedById: actor.userId }, create: { key: REQUIRE_KEY, value: required, updatedById: actor.userId } });
  await recordActivity(null, { actorId: actor.userId, action: required ? "auth.2fa_required_on" : "auth.2fa_required_off", ip: actor.ip });
}

/** ¿Debe este usuario configurar la verificación antes de seguir usando el sistema? */
export const needsTwoFactorSetup = (userHasTwoFactor: boolean, required: boolean) => required && !userHasTwoFactor;

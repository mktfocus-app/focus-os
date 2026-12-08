import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { hashPassword } from "@/server/auth/password";
import { completeTwoFactorLogin, login } from "@/server/auth/auth-service";
import { adminResetTwoFactor, beginTwoFactorSetup, confirmTwoFactorSetup, disableTwoFactor, regenerateRecoveryCodes, setTwoFactorRequired } from "@/server/auth/two-factor";
import { signPending } from "@/server/auth/pending";
import { base32Decode, currentStep, hotp } from "@/server/auth/totp";
import { ForbiddenError } from "@/server/auth/actor";
import { actorFor } from "./helpers";

const PASSWORD = "correct-horse-battery-staple";
const META = { ip: "198.51.100.1", userAgent: "vitest" };
let n = 0;

async function cleanup() {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.user.deleteMany({ where: { email: { startsWith: "test-sec-" } } });
    await tx.activityLog.deleteMany({ where: { OR: [{ ip: { startsWith: "198.51.100." } }, { ip: { startsWith: "203.0.113." } }, { action: { startsWith: "auth.2fa" } }] } });
    await tx.systemSetting.deleteMany({ where: { key: "security.require_2fa" } });
  });
  delete process.env.LOGIN_IP_MAX_FAILURES;
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

async function mkUser(roleKey = "COMMUNITY") {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
  const email = `test-sec-${Date.now()}-${n++}@t.test`;
  const u = await prisma.user.create({ data: { email, name: "Test Seguridad", passwordHash: await hashPassword(PASSWORD), roleId: role.id } });
  return { id: u.id, email };
}
const codeFor = async (userId: string, offset = 0) => {
  const { decryptSecret } = await import("@/server/auth/secret-box");
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return hotp(base32Decode(decryptSecret(u.totpSecretEnc!)), currentStep() + offset);
};
/** Activa la verificación en dos pasos de un usuario y devuelve sus códigos de respaldo. */
async function enable2fa(userId: string) {
  await beginTwoFactorSetup(userId);
  return confirmTwoFactorSetup(userId, await codeFor(userId));
}
const sessions = (userId: string) => prisma.session.count({ where: { userId, revokedAt: null } });
const pendingFor = async (email: string) => { const r = await login(email, PASSWORD, META); if (r.kind !== "2fa") throw new Error("se esperaba el paso 2FA"); return r.pending; };

describe("verificación en dos pasos", () => {
  it("sin 2FA el inicio de sesión funciona como siempre", async () => {
    const u = await mkUser();
    const r = await login(u.email, PASSWORD, META);
    expect(r.kind).toBe("session");
    expect(await sessions(u.id)).toBe(1);
  });

  it("activar: el secreto se guarda cifrado, hay 10 códigos de respaldo (solo su huella) y no queda activa hasta confirmar", async () => {
    const u = await mkUser();
    const setup = await beginTwoFactorSetup(u.id);
    let row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.totpEnabledAt).toBeNull();
    expect(row.totpSecretEnc).not.toContain(setup.secret); // cifrado
    expect(setup.otpauth).toContain(`secret=${setup.secret}`);
    await expect(confirmTwoFactorSetup(u.id, "000000")).rejects.toThrow(/no es correcto/);
    const codes = await confirmTwoFactorSetup(u.id, await codeFor(u.id));
    row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(codes).toHaveLength(10);
    expect(codes[0]).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    expect(row.totpEnabledAt).not.toBeNull();
    expect(row.recoveryCodeHashes).toHaveLength(10);
    expect(JSON.stringify(row.recoveryCodeHashes)).not.toContain(codes[0]!.replace("-", ""));
    await expect(beginTwoFactorSetup(u.id)).rejects.toThrow(/ya está activa/);
  });

  it("con 2FA, la contraseña sola NO abre sesión; con el código sí; el mismo código no sirve dos veces", async () => {
    const u = await mkUser();
    await enable2fa(u.id);
    const pending = await pendingFor(u.email);
    expect(await sessions(u.id)).toBe(0);
    // el código que se usó al activar ya está «gastado»: no sirve para entrar
    await expect(completeTwoFactorLogin(pending, await codeFor(u.id), META)).rejects.toThrow(/Código incorrecto/);
    const ok = await completeTwoFactorLogin(pending, await codeFor(u.id, 1), META); // el siguiente paso de tiempo (dentro de la tolerancia)
    expect(ok.token).toBeTruthy();
    expect(await sessions(u.id)).toBe(1);
    await expect(completeTwoFactorLogin(pending, await codeFor(u.id, 1), META)).rejects.toThrow(/Código incorrecto/); // repetido
  });

  it("un pase alterado, vencido o ausente no sirve", async () => {
    const u = await mkUser();
    await enable2fa(u.id);
    await expect(completeTwoFactorLogin(undefined, "123456", META)).rejects.toThrow(/expiró/);
    await expect(completeTwoFactorLogin("x.y.z", "123456", META)).rejects.toThrow(/expiró/);
    const old = signPending(u.id, Date.now() - 10 * 60 * 1000);
    await expect(completeTwoFactorLogin(old, await codeFor(u.id, 1), META)).rejects.toThrow(/expiró/);
  });

  it("5 códigos incorrectos bloquean la cuenta, y la contraseña correcta no reinicia el contador", async () => {
    const u = await mkUser();
    await enable2fa(u.id);
    const pending = await pendingFor(u.email);
    for (let i = 0; i < 3; i++) await expect(completeTwoFactorLogin(pending, "000000", META)).rejects.toThrow(/Código incorrecto/);
    await pendingFor(u.email); // contraseña correcta otra vez
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).failedLogins).toBe(3); // NO se reinició
    for (let i = 0; i < 2; i++) await expect(completeTwoFactorLogin(pending, "000000", META)).rejects.toThrow(/Código incorrecto/);
    await expect(completeTwoFactorLogin(pending, await codeFor(u.id, 1), META)).rejects.toThrow(/bloqueada/); // ni con el código bueno
    expect(await sessions(u.id)).toBe(0);
  });

  it("los códigos de respaldo sirven una sola vez y avisan al usuario", async () => {
    const u = await mkUser();
    const codes = await enable2fa(u.id);
    const pending = await pendingFor(u.email);
    const r = await completeTwoFactorLogin(pending, codes[0]!.toLowerCase(), META); // acepta minúsculas
    expect(r.token).toBeTruthy();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).recoveryCodeHashes).toHaveLength(9);
    await expect(completeTwoFactorLogin(pending, codes[0]!, META)).rejects.toThrow(/Código incorrecto/);
    expect(await prisma.notification.count({ where: { userId: u.id, title: { contains: "código de respaldo" } } })).toBe(1);
    // usos simultáneos del mismo código: solo uno gana
    const [a, b] = await Promise.allSettled([completeTwoFactorLogin(pending, codes[1]!, META), completeTwoFactorLogin(pending, codes[1]!, META)]);
    expect([a.status, b.status].sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("desactivar exige contraseña Y código; regenerar exige contraseña y anula los códigos anteriores", async () => {
    const u = await mkUser();
    const codes = await enable2fa(u.id);
    await expect(disableTwoFactor(u.id, "otra-contraseña-larga", await codeFor(u.id, 1))).rejects.toThrow(/contraseña/);
    await expect(disableTwoFactor(u.id, PASSWORD, "000000")).rejects.toThrow(/código/);
    await expect(regenerateRecoveryCodes(u.id, "mala")).rejects.toThrow(/contraseña/);
    const fresh = await regenerateRecoveryCodes(u.id, PASSWORD);
    expect(fresh).toHaveLength(10);
    const pending = await pendingFor(u.email);
    await expect(completeTwoFactorLogin(pending, codes[2]!, META)).rejects.toThrow(/Código incorrecto/); // anteriores anulados
    await disableTwoFactor(u.id, PASSWORD, fresh[0]!);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row).toMatchObject({ totpEnabledAt: null, totpSecretEnc: null, recoveryCodeHashes: [] });
    expect((await login(u.email, PASSWORD, META)).kind).toBe("session");
  });

  it("un administrador restablece la verificación de otra persona y se cierran sus sesiones; los demás no pueden", async () => {
    const victim = await mkUser();
    await enable2fa(victim.id);
    const plain = await mkUser();
    await login(plain.email, PASSWORD, META);
    await prisma.session.create({ data: { tokenHash: `t-${Date.now()}`, userId: victim.id, expiresAt: new Date(Date.now() + 3600_000) } });
    const admin = await mkUser("ADMIN");
    await expect(adminResetTwoFactor(actorFor("COMMUNITY", [], plain.id), victim.id)).rejects.toBeInstanceOf(ForbiddenError);
    await adminResetTwoFactor(actorFor("ADMIN", [], admin.id), victim.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: victim.id } })).totpEnabledAt).toBeNull();
    expect(await sessions(victim.id)).toBe(0);
    expect((await login(victim.email, PASSWORD, META)).kind).toBe("session");
  });

  it("exigirla al equipo: solo quien ya la tiene puede activarlo, y solo con permiso de usuarios", async () => {
    const admin = await mkUser("ADMIN");
    const a = actorFor("ADMIN", [], admin.id);
    await expect(setTwoFactorRequired(a, true)).rejects.toThrow(/Primero activa tu propia/);
    await enable2fa(admin.id);
    await setTwoFactorRequired(a, true);
    expect(await prisma.systemSetting.findUnique({ where: { key: "security.require_2fa" } })).toMatchObject({ value: true });
    await expect(setTwoFactorRequired(actorFor("COMMUNITY", [], admin.id), false)).rejects.toBeInstanceOf(ForbiddenError);
    await setTwoFactorRequired(a, false);
  });
});

describe("límite de intentos por conexión", () => {
  it("tras demasiados fallos desde una IP se bloquea hasta con la contraseña correcta; otra IP no se afecta", async () => {
    process.env.LOGIN_IP_MAX_FAILURES = "3";
    const u = await mkUser();
    const bad = { ip: "203.0.113.9", userAgent: "x" };
    for (let i = 0; i < 3; i++) await expect(login(`no-existe-${i}@t.test`, "x", bad)).rejects.toThrow(/incorrectos/); // correos inexistentes también cuentan
    await expect(login(u.email, PASSWORD, bad)).rejects.toThrow(/Demasiados intentos/);
    expect((await login(u.email, PASSWORD, { ip: "203.0.113.10", userAgent: "x" })).kind).toBe("session");
    expect((await login(u.email, PASSWORD, { ip: null, userAgent: "x" })).kind).toBe("session"); // sin IP conocida no se limita por IP
  });

  it("los fallos del código de verificación también cuentan para el límite", async () => {
    process.env.LOGIN_IP_MAX_FAILURES = "3";
    const u = await mkUser();
    await enable2fa(u.id);
    const meta = { ip: "203.0.113.20", userAgent: "x" };
    const r = await login(u.email, PASSWORD, meta);
    if (r.kind !== "2fa") throw new Error("2fa");
    for (let i = 0; i < 3; i++) await expect(completeTwoFactorLogin(r.pending, "000000", meta)).rejects.toThrow();
    await expect(completeTwoFactorLogin(r.pending, await codeFor(u.id, 1), meta)).rejects.toThrow(/Demasiados intentos|bloqueada/);
  });
});

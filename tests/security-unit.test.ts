import { afterEach, describe, expect, it } from "vitest";
import { base32Decode, base32Encode, currentStep, hotp, otpauthUrl, verifyTotp } from "@/server/auth/totp";
import { decryptSecret, encryptSecret } from "@/server/auth/secret-box";
import { PENDING_TTL_MS, readPending, signPending } from "@/server/auth/pending";
import { clientIp } from "@/server/auth/ip";
import { needsTwoFactorSetup } from "@/server/auth/two-factor";

// Vectores oficiales del RFC 6238 (secreto ASCII "12345678901234567890", HMAC-SHA1); aquí con 6 dígitos.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));
const VECTORS: [number, string][] = [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"]];

describe("TOTP (RFC 6238)", () => {
  it("coincide con los vectores oficiales", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    for (const [t, code] of VECTORS) expect(hotp(base32Decode(RFC_SECRET), Math.floor(t / 30))).toBe(code);
  });
  it("base32 va y vuelve", () => {
    const b = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 9, 8, 7]);
    expect(base32Decode(base32Encode(b)).equals(b)).toBe(true);
    expect(() => base32Decode("1189!")).toThrow();
  });
  it("acepta ±1 paso de desfase de reloj, rechaza más y rechaza formatos raros", () => {
    const now = 1111111109 * 1000; // paso 37037036
    expect(verifyTotp(RFC_SECRET, "081804", { nowMs: now })).toBe(currentStep(now));
    expect(verifyTotp(RFC_SECRET, "081804", { nowMs: now + 30_000 })).toBe(currentStep(now)); // un paso después
    expect(verifyTotp(RFC_SECRET, "081804", { nowMs: now + 90_000 })).toBeNull(); // tres pasos: ya no vale
    for (const bad of ["", "12345", "1234567", "abcdef", "08 1804"]) expect(verifyTotp(RFC_SECRET, bad, { nowMs: now })).toBeNull();
  });
  it("un código ya usado no vale otra vez (anti-repetición)", () => {
    const now = 1111111109 * 1000;
    const step = verifyTotp(RFC_SECRET, "081804", { nowMs: now })!;
    expect(verifyTotp(RFC_SECRET, "081804", { nowMs: now, lastStep: step })).toBeNull();
    expect(verifyTotp(RFC_SECRET, "081804", { nowMs: now, lastStep: step - 1 })).toBe(step);
  });
  it("la URL para la app de autenticación lleva emisor, correo y secreto", () => {
    const u = otpauthUrl("ana@focus.mx", "ABC234");
    expect(u).toMatch(/^otpauth:\/\/totp\/FOCUS%20OS:ana%40focus\.mx\?secret=ABC234&issuer=FOCUS%20OS&algorithm=SHA1&digits=6&period=30$/);
  });
});

describe("cifrado de secretos (AES-256-GCM)", () => {
  const saved = process.env.ENCRYPTION_KEY;
  afterEach(() => { process.env.ENCRYPTION_KEY = saved; });
  it("cifra y descifra, y cada cifrado es distinto", () => {
    const a = encryptSecret("JBSWY3DPEHPK3PXP"), b = encryptSecret("JBSWY3DPEHPK3PXP");
    expect(a).not.toBe(b);
    expect(a).not.toContain("JBSWY3DPEHPK3PXP");
    expect(decryptSecret(a)).toBe("JBSWY3DPEHPK3PXP");
  });
  it("detecta alteraciones y rechaza una clave distinta o ausente", () => {
    const a = encryptSecret("secreto");
    const [v, iv, tag, ct] = a.split(".");
    expect(() => decryptSecret([v, iv, tag, Buffer.from("otra-cosa").toString("base64url")].join("."))).toThrow();
    expect(() => decryptSecret([v, iv, Buffer.alloc(16).toString("base64url"), ct].join("."))).toThrow();
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    expect(() => decryptSecret(a)).toThrow();
    process.env.ENCRYPTION_KEY = "";
    expect(() => encryptSecret("x")).toThrow(/ENCRYPTION_KEY/);
    process.env.ENCRYPTION_KEY = Buffer.alloc(16).toString("base64"); // clave corta
    expect(() => encryptSecret("x")).toThrow(/ENCRYPTION_KEY/);
  });
});

describe("pase temporal de verificación", () => {
  it("se firma, vence a los 5 minutos y detecta alteraciones", () => {
    const now = 1_700_000_000_000;
    const t = signPending("11111111-1111-1111-1111-111111111111", now);
    expect(readPending(t, now + 1000)).toBe("11111111-1111-1111-1111-111111111111");
    expect(readPending(t, now + PENDING_TTL_MS + 1)).toBeNull();
    expect(readPending(t.replace("1111", "2222"), now + 1000)).toBeNull();
    expect(readPending(t.slice(0, -2) + "xx", now + 1000)).toBeNull();
    expect(readPending("basura", now)).toBeNull();
    expect(readPending(undefined, now)).toBeNull();
  });
});

describe("IP del cliente", () => {
  const h = (o: Record<string, string>) => (n: string) => o[n] ?? null;
  const saved = { hops: process.env.TRUSTED_PROXY_HOPS, cf: process.env.TRUST_CLOUDFLARE };
  afterEach(() => { process.env.TRUSTED_PROXY_HOPS = saved.hops; process.env.TRUST_CLOUDFLARE = saved.cf; if (saved.hops === undefined) delete process.env.TRUSTED_PROXY_HOPS; if (saved.cf === undefined) delete process.env.TRUST_CLOUDFLARE; });
  it("toma la entrada que agregó nuestro proxy, no la que escribió el cliente", () => {
    expect(clientIp(h({ "x-forwarded-for": "9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIp(h({ "x-forwarded-for": "1.1.1.1, 9.9.9.9" }))).toBe("9.9.9.9"); // 1.1.1.1 lo falsificó el cliente
    process.env.TRUSTED_PROXY_HOPS = "2";
    expect(clientIp(h({ "x-forwarded-for": "1.1.1.1, 9.9.9.9, 10.0.0.1" }))).toBe("9.9.9.9");
    expect(clientIp(h({}))).toBeNull();
  });
  it("con Cloudflare usa CF-Connecting-IP solo si se configura", () => {
    const headers = h({ "cf-connecting-ip": "5.5.5.5", "x-forwarded-for": "9.9.9.9" });
    expect(clientIp(headers)).toBe("9.9.9.9");
    process.env.TRUST_CLOUDFLARE = "1";
    expect(clientIp(headers)).toBe("5.5.5.5");
  });
});

describe("política de verificación obligatoria", () => {
  it("solo bloquea a quien la necesita y aún no la tiene", () => {
    expect(needsTwoFactorSetup(false, true)).toBe(true);
    expect(needsTwoFactorSetup(true, true)).toBe(false);
    expect(needsTwoFactorSetup(false, false)).toBe(false);
  });
});

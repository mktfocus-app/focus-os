import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../db/client";

export const SESSION_COOKIE = "focus_session";
const ABSOLUTE_MS = 7 * 24 * 3600 * 1000; // vida máxima
const IDLE_MS = 8 * 3600 * 1000; // inactividad máxima
const TOUCH_EVERY_MS = 60 * 1000;

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createSession(userId: string, meta: { ip?: string | null; userAgent?: string | null } = {}) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      expiresAt: new Date(now + ABSOLUTE_MS),
    },
  });
  return { token, expiresAt: new Date(now + ABSOLUTE_MS) };
}

export async function resolveSession(token: string) {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { role: { include: { permissions: { include: { permission: true } } } }, clientAccess: true } } },
  });
  if (!session || session.revokedAt) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now) return null;
  if (now - session.lastSeenAt.getTime() > IDLE_MS) return null;
  if (!session.user.isActive) return null;
  if (now - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
  }
  return session;
}

export async function revokeSession(token: string) {
  await prisma.session.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeAllUserSessions(userId: string, exceptTokenHash?: string) {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptTokenHash ? { tokenHash: { not: exceptTokenHash } } : {}) },
    data: { revokedAt: new Date() },
  });
}

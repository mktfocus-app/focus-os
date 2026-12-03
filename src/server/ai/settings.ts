import { prisma } from "../db/client";

const PAUSE_KEY = "ai.paused";

export async function isAiPaused(): Promise<boolean> {
  const s = await prisma.systemSetting.findUnique({ where: { key: PAUSE_KEY } });
  return s?.value === true;
}

export async function setAiPaused(paused: boolean, userId: string) {
  await prisma.systemSetting.upsert({
    where: { key: PAUSE_KEY }, update: { value: paused, updatedById: userId }, create: { key: PAUSE_KEY, value: paused, updatedById: userId },
  });
}

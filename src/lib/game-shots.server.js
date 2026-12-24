import "server-only";
import prisma from "@/lib/prisma";
import { staticShots, isShotUrl } from "@/lib/game-shots";

const keyOf = (id) => `game_shots:${id}`;

export async function getShots(productId) {
  const row = await prisma.setting.findUnique({ where: { key: keyOf(productId) }, select: { value: true } }).catch(() => null);
  if (row) {
    try {
      const v = JSON.parse(row.value);
      if (Array.isArray(v)) return v.filter(isShotUrl);
    } catch {}
  }
  return staticShots(productId);
}

export async function saveShots(productId, urls) {
  const value = JSON.stringify(urls);
  await prisma.setting.upsert({ where: { key: keyOf(productId) }, update: { value }, create: { key: keyOf(productId), value } });
}

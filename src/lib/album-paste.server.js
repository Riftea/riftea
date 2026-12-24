import "server-only";
import prisma from "@/lib/prisma";

// Figuritas pegadas en el álbum de cada usuario (Settings, sin migración)
const keyOf = (userId, albumId) => `album_pasted:${userId}:${albumId}`;

export async function getPasted(userId, albumId) {
  if (!userId) return [];
  const row = await prisma.setting.findUnique({ where: { key: keyOf(userId, albumId) }, select: { value: true } }).catch(() => null);
  try {
    const v = JSON.parse(row?.value || "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export async function savePasted(userId, albumId, ids) {
  const key = keyOf(userId, albumId);
  const value = JSON.stringify([...new Set(ids)]);
  await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

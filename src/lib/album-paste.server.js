import "server-only";
import prisma from "@/lib/prisma";

// Figuritas pegadas en el álbum de cada usuario (Settings, sin migración)
const keyOf = (userId, albumId) => `album_pasted:${userId}:${albumId}`;

// Valor: { [stickerId]: { x, y, r } | null } — dónde quedó pegada (corrimiento en fracción del lugar y giro).
// Los viejos eran una lista de ids: se leen como pegadas derechas.
export async function getPasted(userId, albumId) {
  if (!userId) return {};
  const row = await prisma.setting.findUnique({ where: { key: keyOf(userId, albumId) }, select: { value: true } }).catch(() => null);
  try {
    const v = JSON.parse(row?.value || "{}");
    if (Array.isArray(v)) return Object.fromEntries(v.map((id) => [String(id), null]));
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

const clamp = (n, a, b) => Math.max(a, Math.min(b, Number(n) || 0));
export const cleanPlace = (p) => (p ? { x: +clamp(p.x, -0.2, 0.2).toFixed(3), y: +clamp(p.y, -0.2, 0.2).toFixed(3), r: +clamp(p.r, -12, 12).toFixed(1) } : null);

export async function savePasted(userId, albumId, map) {
  const key = keyOf(userId, albumId);
  const value = JSON.stringify(map);
  await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

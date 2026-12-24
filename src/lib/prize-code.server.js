import "server-only";
// Raspaditas: algunos sobres traen una figurita para raspar con el código de desbloqueo de un juego
// (el que carga el superadmin en cada juego). Los códigos viejos de un solo uso ("prize_code:") siguen valiendo.
import crypto from "crypto";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { normCode } from "@/lib/unlock-code.server";

export const SCRATCH_CHANCE = 0.1; // 1 de cada 10 sobres
const key = (c) => `prize_code:${c}`;


// Elige un juego que tenga código de desbloqueo cargado y que el usuario no tenga, y le muestra ese código.
// null si no toca o no hay juegos con código.
export async function maybeScratch(userId) {
  if (Math.random() >= SCRATCH_CHANCE) return null;
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: "unlock_code:" } }, select: { key: true, value: true } });
  const codes = new Map(rows.map((r) => [r.key.slice("unlock_code:".length), normCode(r.value)]).filter(([, c]) => c));
  if (!codes.size) return null;
  const owned = await prisma.purchaseItem.findMany({
    where: { purchase: { userId, status: { in: ACCESS_STATUSES } }, productId: { in: [...codes.keys()] } },
    select: { productId: true },
  });
  const games = await prisma.product.findMany({
    where: {
      id: { in: [...codes.keys()], notIn: owned.map((o) => o.productId) },
      type: "GAME",
      isActive: true,
      isPrivate: false,
      listingStatus: "APPROVED",
      NOT: { sellerId: userId },
    },
    select: { id: true, title: true, coverUrl: true },
  });
  if (!games.length) return null;
  const game = games[crypto.randomInt(0, games.length)];
  const code = codes.get(game.id);
  await prisma.notification
    .create({
      data: {
        userId,
        type: "SYSTEM_ALERT",
        subtype: "PRIZE_CODE",
        title: "🎟️ ¡Te salió una raspadita!",
        message: `Código para desbloquear "${game.title}": ${code}`,
        actionUrl: `/marketplace/${game.id}?codigo=${code}`,
      },
    })
    .catch(() => {});
  return { code, productId: game.id, title: game.title, coverUrl: game.coverUrl };
}

export async function hasPrizeCodes(productId) {
  const n = await prisma.setting.count({ where: { key: { startsWith: "prize_code:" }, value: { contains: productId } } }).catch(() => 0);
  return n > 0;
}

// Si el código es una raspadita sin usar de este contenido, la marca como usada (una sola vez)
export async function claimPrizeCode(raw, productId, userId) {
  const c = normCode(raw);
  if (!c.startsWith("RFT")) return false;
  const row = await prisma.setting.findUnique({ where: { key: key(c) } }).catch(() => null);
  if (!row) return false;
  let v;
  try {
    v = JSON.parse(row.value);
  } catch {
    return false;
  }
  if (v.productId !== productId || v.usedBy) return false;
  const used = JSON.stringify({ ...v, usedBy: userId, usedAt: new Date().toISOString() });
  const r = await prisma.setting.updateMany({ where: { key: key(c), value: row.value }, data: { value: used } });
  return r.count === 1;
}

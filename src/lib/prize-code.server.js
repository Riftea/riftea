import "server-only";
// Raspaditas: algunos sobres traen una carta para raspar con un código de un solo uso para desbloquear
// un juego. Sin tabla nueva: cada código vive en settings como "prize_code:<CODIGO>".
import crypto from "crypto";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { normCode } from "@/lib/unlock-code.server";

export const SCRATCH_CHANCE = 0.1; // 1 de cada 10 sobres
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I para que no se confundan
const key = (c) => `prize_code:${c}`;

function newCode() {
  const pick = (n) => Array.from({ length: n }, () => ABC[crypto.randomInt(0, ABC.length)]).join("");
  return `RFT${pick(4)}${pick(4)}`;
}
export const prettyCode = (c) => `${c.slice(0, 3)}-${c.slice(3, 7)}-${c.slice(7)}`;

// Elige un juego que el usuario no tenga y le genera un código. null si no toca o no hay juegos.
export async function maybeScratch(userId) {
  if (Math.random() >= SCRATCH_CHANCE) return null;
  const owned = await prisma.purchaseItem.findMany({
    where: { purchase: { userId, status: { in: ACCESS_STATUSES } }, product: { type: "GAME" } },
    select: { productId: true },
  });
  const games = await prisma.product.findMany({
    where: {
      type: "GAME",
      isActive: true,
      isPrivate: false,
      listingStatus: "APPROVED",
      priceCents: { gt: 0 },
      id: { notIn: owned.map((o) => o.productId) },
      NOT: { sellerId: userId },
    },
    select: { id: true, title: true, coverUrl: true },
  });
  if (!games.length) return null;
  const game = games[crypto.randomInt(0, games.length)];
  const code = newCode();
  await prisma.setting.create({
    data: { key: key(code), value: JSON.stringify({ productId: game.id, from: userId, at: new Date().toISOString() }) },
  });
  await prisma.notification
    .create({
      data: {
        userId,
        type: "SYSTEM_ALERT",
        subtype: "PRIZE_CODE",
        title: "🎟️ ¡Te salió una raspadita!",
        message: `Código para desbloquear "${game.title}": ${prettyCode(code)}`,
        actionUrl: `/marketplace/${game.id}?codigo=${code}`,
      },
    })
    .catch(() => {});
  return { code: prettyCode(code), productId: game.id, title: game.title, coverUrl: game.coverUrl };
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

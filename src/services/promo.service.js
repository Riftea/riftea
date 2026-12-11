// src/services/promo.service.js
// Códigos amigo: validan y se consumen al crear un sorteo.
import prisma from "@/lib/prisma";
import { TICKET_PRICE, POT_CONTRIBUTION_PER_TICKET } from "@/lib/ticket.server";

export const normalizeCode = (c) => String(c || "").trim().toUpperCase().replace(/\s+/g, "");

/** Devuelve { ok, promo, error } sin consumir. */
export async function checkPromo(code, userId, db = prisma) {
  const c = normalizeCode(code);
  if (!c) return { ok: false, error: "Escribí un código." };
  const promo = await db.promoCode.findUnique({ where: { code: c } });
  if (!promo || !promo.active) return { ok: false, error: "Ese código no existe o ya no está activo." };
  if (promo.expiresAt && promo.expiresAt < new Date()) return { ok: false, error: "Ese código ya venció." };
  if (promo.maxUses != null && promo.uses >= promo.maxUses) return { ok: false, error: "Ese código ya se usó todas las veces." };
  if (userId && promo.maxPerUser > 0) {
    const mine = await db.raffle.count({ where: { promoCodeId: promo.id, ownerId: userId } });
    if (mine >= promo.maxPerUser) return { ok: false, error: "Ya usaste este código." };
  }
  return { ok: true, promo };
}

/** Consume un uso de forma atómica (dentro de la transacción de creación). */
export async function consumePromo(tx, promo) {
  const r = await tx.promoCode.updateMany({
    where: {
      id: promo.id,
      active: true,
      ...(promo.maxUses != null ? { uses: { lt: promo.maxUses } } : {}),
    },
    data: { uses: { increment: 1 } },
  });
  if (r.count !== 1) throw new Error("PROMO_EXHAUSTED");
}

export function describePromo(promo) {
  const pct = Math.round((promo.potPerTicket / TICKET_PRICE) * 100);
  const normalPct = Math.round((POT_CONTRIBUTION_PER_TICKET / TICKET_PRICE) * 100);
  return {
    code: promo.code,
    description: promo.description,
    potPerTicket: promo.potPerTicket,
    pctToPrize: pct,
    normalPctToPrize: normalPct,
    text:
      pct >= 100
        ? `El 100% de cada ticket va a tu premio (normalmente ${normalPct}%). Necesitás menos tickets para completarlo.`
        : `El ${pct}% de cada ticket va a tu premio (normalmente ${normalPct}%).`,
  };
}

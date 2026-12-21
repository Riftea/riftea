// src/services/referral.service.js
// Referidos: quien comparte su link (riftea.com/?ref=CODIGO) gana un porcentaje
// de cada compra aprobada que llegue por ese link.
//
// - El link guarda el código en una cookie por 30 días (último link gana).
// - Al crear la compra se anota quién la trajo (nunca uno mismo).
// - Al aprobarse el pago se calcula la comisión (REFERRAL_PERCENT, por defecto 10%)
//   y se avisa al referidor. La transferencia de esa plata hoy es manual.

import { credit } from "@/services/wallet.service";
import crypto from "node:crypto";
import prisma from "@/lib/prisma";

export const REFERRAL_COOKIE = "riftea_ref";

export function referralPercent() {
  const n = Number(process.env.REFERRAL_PERCENT);
  return Number.isFinite(n) && n >= 0 && n <= 50 ? n : 10;
}

export function normalizeCode(code) {
  return String(code || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 30);
}

/** Lee el código de referido de la cookie del pedido. */
export function referralCodeFromRequest(req) {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${REFERRAL_COOKIE}=([^;]+)`));
  return m ? normalizeCode(decodeURIComponent(m[1])) : "";
}

/** Devuelve el id del referidor para una compra (o null). Nunca el propio comprador. */
export async function resolveReferrerId(req, buyerUserId) {
  const code = referralCodeFromRequest(req);
  if (!code) return null;
  const u = await prisma.user.findUnique({ where: { referralCode: code }, select: { id: true, isActive: true } });
  if (!u || !u.isActive || u.id === buyerUserId) return null;
  return u.id;
}

function slugFromName(name) {
  return normalizeCode(
    String(name || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/\s+/g, "")
  );
}

/** Devuelve (y crea si hace falta) el código de referido del usuario. */
export async function ensureReferralCode(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { referralCode: true, name: true, lastNameChange: true },
  });
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.referralCode) return user.referralCode;

  // Con el nombre elegido en el perfil si existe (nunca el nombre real de Google)
  const base = (user.lastNameChange && slugFromName(user.name)) || "";
  const candidates = [];
  if (base.length >= 3) candidates.push(base, `${base}${crypto.randomInt(10, 99)}`);
  for (let i = 0; i < 5; i++) candidates.push(crypto.randomBytes(4).toString("hex").slice(0, 7));

  for (const code of candidates) {
    try {
      const res = await prisma.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } });
      if (res.count === 1) return code;
      const again = await prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } });
      if (again?.referralCode) return again.referralCode;
    } catch {
      // código ocupado por otro usuario: probamos el siguiente
    }
  }
  throw new Error("REFERRAL_CODE_UNAVAILABLE");
}

/**
 * Al aprobarse una compra: calcula y registra la comisión del referidor (una sola vez).
 * Llamar después de marcar la compra como aprobada.
 */
export async function creditReferralForPurchase(purchaseId) {
  try {
    const p = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      select: { id: true, amount: true, referrerId: true, referralStatus: true, status: true },
    });
    if (!p?.referrerId || p.referralStatus) return null;
    if (String(p.status).toLowerCase() !== "approved") return null;

    const amount = Math.floor((p.amount * referralPercent()) / 100);
    const res = await prisma.purchase.updateMany({
      where: { id: purchaseId, referralStatus: null },
      data: { referralAmount: amount, referralStatus: "EARNED" },
    });
    if (res.count !== 1) return null;
    await credit({ userId: p.referrerId, kind: "REFERRAL", amountCents: amount, sourceId: purchaseId, note: "Comisión por referido" });

    const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(amount / 100);
    await prisma.notification
      .create({
        data: {
          userId: p.referrerId,
          type: "SYSTEM_ALERT",
          subtype: "REFERRAL_EARNED",
          title: "💸 Ganaste por tu link",
          message: `Alguien compró con tu link de referido. Te corresponden ${pesos}.`,
          actionUrl: "/billetera",
          isActionable: true,
        },
      })
      .catch(() => {});
    return { amount };
  } catch (e) {
    console.error(`[referral] compra ${purchaseId}:`, e?.message || e);
    return null;
  }
}

/** Resumen para la página "Mis referidos". */
export async function referralSummary(userId) {
  const code = await ensureReferralCode(userId);
  const rows = await prisma.purchase.findMany({
    where: { referrerId: userId, referralStatus: { in: ["EARNED", "PAID"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, referralAmount: true, referralStatus: true, createdAt: true },
    take: 100,
  });
  const sum = (st) => rows.filter((r) => r.referralStatus === st).reduce((a, r) => a + (r.referralAmount || 0), 0);
  return {
    code,
    percent: referralPercent(),
    sales: rows.length,
    earnedCents: sum("EARNED"),
    paidCents: sum("PAID"),
    recent: rows.slice(0, 20),
  };
}

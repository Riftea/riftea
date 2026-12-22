// Pago por transferencia con aprobación manual del superadmin.
// Cada pedido tiene un monto único (precio + centavos) para reconocer la transferencia en el banco.
import prisma from "@/lib/prisma";
import { settlePurchase } from "@/services/payment-settle.service";

export const TRANSFER_HOURS = 48;

export function transferConfig() {
  const alias = String(process.env.PAY_TRANSFER_ALIAS || "").trim();
  const holder = String(process.env.PAY_TRANSFER_HOLDER || "").trim();
  const bank = String(process.env.PAY_TRANSFER_BANK || "").trim();
  return { alias, holder, bank, enabled: !!alias };
}

/** Qué método usa el checkout: con el alias/CVU cargado, transferencia (salvo PAY_METHOD=mercadopago). */
export function checkoutMethod() {
  const t = transferConfig();
  if (t.enabled && String(process.env.PAY_METHOD || "") !== "mercadopago") return "transfer";
  return "mercadopago";
}

// paymentId de una transferencia: "transfer:-<centavos>" → se RESTAN del precio (el comprador nunca paga
// más de lo que vio: $10.000 → $9.999,63). Los pedidos viejos "transfer:<centavos>" los sumaban.
export const transferCents = (paymentId) => {
  const m = /^transfer:(-?)(\d{1,2})$/.exec(String(paymentId || ""));
  return m ? (m[1] ? -1 : 1) * Number(m[2]) : 0;
};
export const isTransfer = (p) => ["transfer", "transfer_sent"].includes(String(p?.paymentMethod || ""));
export const transferAmountCents = (p) => (Number(p.amount) || 0) + transferCents(p.paymentId);
export const transferExpiresAt = (p) => new Date(new Date(p.createdAt).getTime() + TRANSFER_HOURS * 3600 * 1000);

/** Centavos a descontar (1-99) que no use otro pedido pendiente del mismo monto. */
// Usar dentro de una transacción con lockTransferAmount para que dos compras no tomen los mismos centavos.
// Los avisados ("Ya transferí") siguen reservados aunque pasen las 48 h, hasta que se aprueben o rechacen.
export async function pickUniqueCents(amountCents, db = prisma) {
  const since = new Date(Date.now() - TRANSFER_HOURS * 3600 * 1000);
  const rows = await db.purchase.findMany({
    where: {
      status: "pending",
      amount: amountCents,
      OR: [{ paymentMethod: "transfer_sent" }, { paymentMethod: "transfer", createdAt: { gte: since } }],
    },
    select: { paymentId: true },
  });
  const used = new Set(rows.map((r) => transferCents(r.paymentId)));
  const free = [];
  for (let c = 1; c <= 99; c++) if (!used.has(-c)) free.push(c);
  if (!free.length) return null; // los 99 centavos ocupados: hay que esperar
  return free[Math.floor(Math.random() * free.length)];
}

/** Bloqueo por monto (dentro de una transacción) mientras se eligen los centavos. */
export async function lockTransferAmount(tx, amountCents) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"transfer:" + amountCents}))`;
}

/** Vence los pedidos por transferencia que no avisaron el pago en 48 h. */
export async function expireOldTransfers() {
  const limit = new Date(Date.now() - TRANSFER_HOURS * 3600 * 1000);
  await prisma.purchase.updateMany({
    where: { status: "pending", paymentMethod: "transfer", createdAt: { lt: limit } },
    data: { status: "expired" },
  });
}

export async function notifySuperadmins({ title, message, actionUrl }) {
  const admins = await prisma.user.findMany({ where: { role: "SUPERADMIN" }, select: { id: true } });
  if (!admins.length) return;
  await prisma.notification.createMany({
    data: admins.map((a) => ({ userId: a.id, type: "SYSTEM_ALERT", subtype: "TRANSFER_TO_CHECK", title, message, actionUrl })),
  });
}

/**
 * Aprueba un pedido por transferencia (desde el panel o automático por la notificación del celu).
 * Reserva atómica: si a la vez se rechaza o se aprueba por otro lado, solo una acción gana.
 * Devuelve { ok, error? }.
 */
export async function approveTransfer(id, { actorId = null, source = "panel", payer = null } = {}) {
  const p = await prisma.purchase.findUnique({ where: { id }, select: { id: true, userId: true, paymentMethod: true, paymentId: true } });
  if (!p || !isTransfer(p)) return { ok: false, error: "No encontrado", status: 404 };
  const claim = await prisma.purchase.updateMany({ where: { id, status: { in: ["pending", "expired"] } }, data: { status: "approving" } });
  if (claim.count !== 1) return { ok: false, error: "Ya no está pendiente", status: 409 };
  let r;
  try {
    r = await settlePurchase({ purchaseId: id, statusMapped: "approved", meta: { paymentMethod: "transfer", paymentId: p.paymentId } });
  } catch (e) {
    await prisma.purchase.updateMany({ where: { id, status: "approving" }, data: { status: "pending" } }).catch(() => {});
    throw e;
  }
  if (r.justApproved) {
    await prisma.notification.create({
      data: {
        userId: p.userId,
        type: "PURCHASE_CONFIRMATION",
        subtype: "TRANSFER_APPROVED",
        title: "✅ Tu pago se confirmó",
        message: "Ya podés ver y descargar tu compra en Mis compras.",
        actionUrl: "/mis-compras",
      },
    }).catch(() => {});
  }
  await prisma.auditLog.create({
    data: { action: source === "auto" ? "transfer_auto_approved" : "transfer_approved", userId: actorId, targetType: "purchase", targetId: id, newValues: payer ? { payer } : undefined },
  }).catch(() => {});
  return { ok: true };
}

/** Lee "Recibiste $1.240,25 … Giaroli, Agustina te envió dinero." → { cents, payer } */
export function parseTransferNotification(text) {
  const t = String(text || "");
  const m = /\$\s?(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})/.exec(t);
  if (!m) return null;
  const cents = Number(m[1].replace(/\./g, "")) * 100 + Number(m[2]);
  const pm = /([^\n.$]{2,80}?)\s+te (?:envió|envio|transfirió|transfirio)/i.exec(t);
  return { cents, payer: pm ? pm[1].trim() : null };
}

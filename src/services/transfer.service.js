// Pago por transferencia con aprobación manual del superadmin.
// Cada pedido tiene un monto único (precio + centavos) para reconocer la transferencia en el banco.
import prisma from "@/lib/prisma";
import { isMpTestMode } from "@/services/payment-settle.service";

export const TRANSFER_HOURS = 48;

export function transferConfig() {
  const alias = String(process.env.PAY_TRANSFER_ALIAS || "").trim();
  const holder = String(process.env.PAY_TRANSFER_HOLDER || "").trim();
  const bank = String(process.env.PAY_TRANSFER_BANK || "").trim();
  return { alias, holder, bank, enabled: !!alias };
}

/** Qué método usa el checkout: transferencia si hay alias y (MP está en prueba o se forzó con PAY_METHOD=transfer). */
export function checkoutMethod() {
  const t = transferConfig();
  if (t.enabled && (isMpTestMode() || String(process.env.PAY_METHOD || "") === "transfer")) return "transfer";
  return "mercadopago";
}

// paymentId de una transferencia: "transfer:<centavos>"
export const transferCents = (paymentId) => {
  const m = /^transfer:(\d{1,2})$/.exec(String(paymentId || ""));
  return m ? Number(m[1]) : 0;
};
export const isTransfer = (p) => ["transfer", "transfer_sent"].includes(String(p?.paymentMethod || ""));
export const transferAmountCents = (p) => (Number(p.amount) || 0) + transferCents(p.paymentId);
export const transferExpiresAt = (p) => new Date(new Date(p.createdAt).getTime() + TRANSFER_HOURS * 3600 * 1000);

/** Centavos (1-99) que no use otro pedido pendiente del mismo monto. */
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
  for (let c = 1; c <= 99; c++) if (!used.has(c)) free.push(c);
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

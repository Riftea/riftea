// src/services/wallet.service.js
// Saldo de referidos: se gana con comisiones y se usa canjeando tickets (lo principal)
// o pidiendo una transferencia (la hace un admin a mano).
import prisma from "@/lib/prisma";
import { generateTicketData } from "@/lib/crypto.server";
import { ticketPriceCents } from "@/lib/commerce";

export const MIN_WITHDRAW_CENTS = () => ticketPriceCents(); // $10.000

/** Saldo disponible en centavos (dentro de una transacción si se pasa `db`). */
export async function walletBalance(userId, db = prisma) {
  const [earned, spent] = await Promise.all([
    db.purchase.aggregate({
      where: { referrerId: userId, referralStatus: { in: ["EARNED", "PAID"] } },
      _sum: { referralAmount: true },
    }),
    db.walletMove.aggregate({
      where: { userId, status: { not: "REJECTED" } },
      _sum: { amountCents: true },
    }),
  ]);
  return Math.max(0, (earned._sum.referralAmount || 0) - (spent._sum.amountCents || 0));
}

async function serial(fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(fn, { isolationLevel: "Serializable", timeout: 15000 });
    } catch (e) {
      if (e?.code === "P2034" && attempt < 4) {
        await new Promise((r) => setTimeout(r, 80 * attempt));
        continue;
      }
      throw e;
    }
  }
}

/** Canjea saldo por tickets (cada uno vale lo mismo que un ticket). */
export async function redeemTickets(userId, quantity = 1) {
  const qty = Math.max(1, Math.min(50, Math.trunc(quantity) || 1));
  const price = ticketPriceCents();
  return serial(async (tx) => {
    const balance = await walletBalance(userId, tx);
    if (balance < price * qty) throw new Error("INSUFFICIENT_BALANCE");
    const created = [];
    for (let i = 0; i < qty; i++) {
      const t = generateTicketData(userId);
      const ticket = await tx.ticket.create({
        data: {
          uuid: t.uuid,
          code: t.displayCode,
          hash: t.hmac,
          generatedAt: t.generatedAt,
          userId,
          raffleId: null,
          status: "AVAILABLE",
          metodoPago: "REFERRAL_CREDIT",
        },
        select: { id: true, code: true },
      });
      await tx.walletMove.create({
        data: { userId, kind: "REDEEM_TICKET", amountCents: price, status: "DONE", ticketId: ticket.id },
      });
      created.push(ticket);
    }
    await tx.notification.create({
      data: {
        userId,
        type: "SYSTEM_ALERT",
        subtype: "TICKET_GIFT_RECEIVED",
        title: "🎟 ¡Canjeaste tu saldo!",
        message: `Recibiste ${qty} ${qty === 1 ? "ticket" : "tickets"} para usar en cualquier sorteo.`,
        actionUrl: "/mis-tickets",
      },
    });
    return { tickets: created, balance: balance - price * qty };
  });
}

/** Pide transferir todo el saldo (mínimo $10.000) a la cuenta de cobro cargada. */
export async function requestWithdraw(userId) {
  const min = MIN_WITHDRAW_CENTS();
  return serial(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { payoutAccount: true } });
    if (!user?.payoutAccount) throw new Error("PAYOUT_REQUIRED");
    const pending = await tx.walletMove.count({ where: { userId, kind: "WITHDRAW", status: "PENDING" } });
    if (pending > 0) throw new Error("WITHDRAW_PENDING");
    const balance = await walletBalance(userId, tx);
    if (balance < min) throw new Error("INSUFFICIENT_BALANCE");
    const move = await tx.walletMove.create({
      data: { userId, kind: "WITHDRAW", amountCents: balance, status: "PENDING", payoutAccount: user.payoutAccount },
    });
    return { move, balance: 0 };
  });
}

export async function walletSummary(userId) {
  const [balance, moves] = await Promise.all([
    walletBalance(userId),
    prisma.walletMove.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return {
    balanceCents: balance,
    ticketPriceCents: ticketPriceCents(),
    minWithdrawCents: MIN_WITHDRAW_CENTS(),
    pendingWithdraw: moves.find((m) => m.kind === "WITHDRAW" && m.status === "PENDING") || null,
    moves: moves.map((m) => ({ id: m.id, kind: m.kind, amountCents: m.amountCents, status: m.status, createdAt: m.createdAt })),
  };
}

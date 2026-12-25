// src/services/wallet.service.js
// Billetera interna de Riftea. Un libro de movimientos que NO se edita: el saldo siempre se calcula.
//
// Créditos (entran):  REFERRAL (comisión por link) · SALE (venta de contenido) · PRIZE (premio entregado)
// Débitos (salen):    REDEEM_TICKET (canje por ticket) · WITHDRAW (transferencia a su cuenta)
//
// Reglas de seguridad:
//  - Cada crédito tiene un origen único (kind + sourceId): no se puede acreditar dos veces lo mismo.
//  - Espera anti-contracargo: los créditos se pueden CANJEAR al instante pero RETIRAR recién a los N días.
//  - Retiros: solo a la cuenta de cobro propia, con 72 h de bloqueo si la cambió, tope diario,
//    un retiro a la vez, y doble firma de admins para montos grandes.
//  - Contracargo / reembolso: los créditos de esa compra pasan a REVERSED. Si ya se habían usado,
//    el saldo queda negativo y se bloquean los retiros hasta cubrirlo.
//  - Todo débito se hace en transacción serializable: no hay doble gasto.
import prisma from "@/lib/prisma";
// (las chances se emiten con createChanceBundles)
import { ticketPriceCents, chancePriceCents } from "@/lib/commerce";
import { createChanceBundles, createChances } from "@/lib/chance-bundle.server";

const envInt = (name, def) => {
  const v = parseInt(String(process.env[name] ?? "").replace(/[_\s]/g, ""), 10);
  return Number.isFinite(v) && v >= 0 ? v : def;
};

export const CREDIT_KINDS = ["REFERRAL", "SALE", "PRIZE"];
export const DEBIT_KINDS = ["REDEEM_TICKET", "WITHDRAW"];
const LIVE = { notIn: ["REJECTED", "REVERSED"] };

export const walletConfig = () => ({
  holdDays: envInt("WALLET_HOLD_DAYS", 15),
  // Reparto de cada venta: 50% pozo de premios · 20% creador · 10% referido · 20% Riftea
  sellerSharePercent: envInt("SELLER_SHARE_PERCENT", 20), // $400 de cada $2.000
  minWithdrawCents: ticketPriceCents(), // $10.000
  dailyWithdrawLimitCents: envInt("WALLET_DAILY_WITHDRAW_LIMIT", 300000) * 100,
  dualApprovalFromCents: envInt("WALLET_DUAL_APPROVAL_FROM", 100000) * 100,
  payoutChangeCooldownHours: envInt("WALLET_PAYOUT_COOLDOWN_HOURS", 72),
});

const addDays = (d, n) => new Date(d.getTime() + n * 24 * 3600 * 1000);

/* ============================ Saldos ============================ */

export async function walletBalances(userId, db = prisma, now = new Date()) {
  const [creditsAll, creditsReady, debits] = await Promise.all([
    db.walletMove.aggregate({ where: { userId, kind: { in: CREDIT_KINDS }, status: LIVE }, _sum: { amountCents: true } }),
    db.walletMove.aggregate({
      where: { userId, kind: { in: CREDIT_KINDS }, status: LIVE, OR: [{ availableAt: null }, { availableAt: { lte: now } }] },
      _sum: { amountCents: true },
    }),
    db.walletMove.aggregate({ where: { userId, kind: { in: DEBIT_KINDS }, status: LIVE }, _sum: { amountCents: true } }),
  ]);
  const total = (creditsAll._sum.amountCents || 0) - (debits._sum.amountCents || 0);
  // Lo retirable sale de lo ya liberado, descontando TODO lo gastado (criterio conservador)
  const withdrawable = (creditsReady._sum.amountCents || 0) - (debits._sum.amountCents || 0);
  return {
    balanceCents: total, // puede ser negativo si hubo un contracargo después de usar el saldo
    withdrawableCents: Math.max(0, withdrawable),
    onHoldCents: Math.max(0, total - Math.max(0, withdrawable)),
  };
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

/* ============================ Créditos ============================ */

/** Acredita una sola vez por (kind, sourceId, userId). Devuelve el movimiento o null si ya existía. */
export async function credit({ userId, kind, amountCents, sourceId, note, db = prisma, now = new Date() }) {
  if (!userId || !CREDIT_KINDS.includes(kind) || !(amountCents > 0) || !sourceId) return null;
  // skipDuplicates = ON CONFLICT DO NOTHING: si ya estaba acreditado no falla
  // (un error acá invalidaría el resto de la transacción en Postgres)
  const r = await db.walletMove.createMany({
    data: [
      {
        userId,
        kind,
        amountCents: Math.floor(amountCents),
        status: "DONE",
        sourceId: String(sourceId),
        availableAt: addDays(now, walletConfig().holdDays),
        note: note || null,
      },
    ],
    skipDuplicates: true,
  });
  return r.count === 1 ? { amountCents: Math.floor(amountCents) } : null;
}

/** Al aprobarse una compra: la parte de cada vendedor (salvo cuando el vendedor es Riftea). */
export async function creditSalesForPurchase(purchaseId) {
  try {
    const items = await prisma.purchaseItem.findMany({
      where: { purchaseId },
      select: {
        quantity: true,
        unitPrice: true,
        product: { select: { title: true, seller: { select: { id: true, role: true } } } },
      },
    });
    const pct = walletConfig().sellerSharePercent;
    const perSeller = {};
    for (const it of items) {
      const s = it.product?.seller;
      if (!s?.id || String(s.role).toUpperCase() === "SUPERADMIN") continue; // contenido propio de Riftea
      perSeller[s.id] = (perSeller[s.id] || 0) + Math.floor((it.unitPrice * it.quantity * pct) / 100);
    }
    for (const [sellerId, amount] of Object.entries(perSeller)) {
      const m = await credit({ userId: sellerId, kind: "SALE", amountCents: amount, sourceId: purchaseId, note: "Venta de contenido" });
      if (m) {
        const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(amount / 100);
        await prisma.notification
          .create({
            data: {
              userId: sellerId,
              type: "SYSTEM_ALERT",
              subtype: "SALE_EARNED",
              title: "🛍️ ¡Vendiste contenido!",
              message: `Te corresponden ${pesos}. Ya podés canjearlos por tickets; para transferir, en ${walletConfig().holdDays} días.`,
              actionUrl: "/billetera",
            },
          })
          .catch(() => {});
      }
    }
  } catch (e) {
    console.error(`[wallet] ventas de compra ${purchaseId}:`, e?.message || e);
  }
}

/** Reembolso / contracargo: anula los créditos que salieron de esa compra. */
export async function reverseCreditsForPurchase(purchaseId, reason = "Reembolso o contracargo") {
  // Todo junto en una transacción: o se anula completo o no se anula nada
  return serial(async (tx) => {
  const prisma = tx;
  const credits = await prisma.walletMove.findMany({
    where: { sourceId: purchaseId, kind: { in: ["REFERRAL", "SALE"] }, status: "DONE" },
    select: { userId: true },
  });
  const r = await prisma.walletMove.updateMany({
    where: { sourceId: purchaseId, kind: { in: ["REFERRAL", "SALE"] }, status: "DONE" },
    data: { status: "REVERSED", note: reason },
  });

  // Tickets de regalo de esa compra que todavía no se usaron: se anulan
  const gift = await prisma.ticket.updateMany({
    where: { purchaseId, status: "AVAILABLE", raffleId: null },
    data: { status: "DELETED" },
  });

  // A quien le quedó el saldo negativo, se le anulan tickets canjeados sin usar hasta cubrirlo
  const price = ticketPriceCents();
  for (const uid of [...new Set(credits.map((c) => c.userId))]) {
    let { balanceCents } = await walletBalances(uid, tx);
    if (balanceCents >= 0) continue;
    const redeemed = await prisma.walletMove.findMany({
      where: { userId: uid, kind: "REDEEM_TICKET", status: "DONE" },
      orderBy: { createdAt: "desc" },
      select: { id: true, ticketId: true, amountCents: true },
    });
    for (const m of redeemed) {
      if (balanceCents >= 0) break;
      if (!m.ticketId) continue;
      // Se anula el ticket entero (sus 5 chances) solo si ninguna se usó todavía
      const first = await prisma.ticket.findUnique({ where: { id: m.ticketId }, select: { bundleCode: true } });
      const group = first?.bundleCode ? { bundleCode: first.bundleCode } : { id: m.ticketId };
      const total = await prisma.ticket.count({ where: group });
      const free = await prisma.ticket.count({ where: { ...group, status: "AVAILABLE", raffleId: null } });
      if (!total || free !== total) continue;
      const t = await prisma.ticket.updateMany({
        where: { ...group, status: "AVAILABLE", raffleId: null },
        data: { status: "DELETED" },
      });
      if (t.count === total) {
        await prisma.walletMove.update({ where: { id: m.id }, data: { status: "REVERSED", note: "Ticket anulado por contracargo" } });
        balanceCents += m.amountCents || price;
      }
    }
  }
  if (r.count || gift.count) console.warn(`[wallet] compra ${purchaseId}: ${r.count} crédito(s) y ${gift.count} ticket(s) anulados`);
  return r.count;
  });
}

/* ============================ Débitos ============================ */

/** Canjea saldo por chances (de a una, $2.000 cada una; al instante, puede usar saldo en espera). */
export async function redeemTickets(userId, quantity = 1) {
  const qty = Math.max(1, Math.min(250, Math.trunc(quantity) || 1)); // cantidad de CHANCES
  const price = chancePriceCents();
  return serial(async (tx) => {
    const { balanceCents } = await walletBalances(userId, tx);
    if (balanceCents < price * qty) throw new Error("INSUFFICIENT_BALANCE");
    const chances = await createChances(tx, userId, qty, { metodoPago: "WALLET" });
    // Un movimiento por ticket armado (5 chances o menos), atado a su primera chance: así un
    // contracargo puede anular ese ticket y devolver exactamente lo que costó.
    const byBundle = new Map();
    for (const c of chances) {
      const k = c.bundleCode || c.id;
      if (!byBundle.has(k)) byBundle.set(k, []);
      byBundle.get(k).push(c);
    }
    const created = [];
    for (const list of byBundle.values()) {
      await tx.walletMove.create({ data: { userId, kind: "REDEEM_TICKET", amountCents: price * list.length, status: "DONE", ticketId: list[0].id } });
      created.push({ id: list[0].id, code: list[0].bundleCode, chances: list.length });
    }
    await tx.notification.create({
      data: {
        userId,
        type: "SYSTEM_ALERT",
        subtype: "TICKET_GIFT_RECEIVED",
        title: "🎟 ¡Canjeaste tu saldo!",
        message: `Recibiste ${qty} ${qty === 1 ? "chance" : "chances"} para usar en cualquier sorteo.`,
        actionUrl: "/mis-tickets",
      },
    });
    return { tickets: created, chances: qty, balance: balanceCents - price * qty };
  });
}

/** Pide transferir todo lo retirable a su cuenta de cobro. */
export async function requestWithdraw(userId, now = new Date()) {
  const cfg = walletConfig();
  return serial(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { payoutAccount: true, payoutHolder: true, dni: true, payoutUpdatedAt: true },
    });
    if (!user?.payoutAccount) throw new Error("PAYOUT_REQUIRED");
    if (!user.dni) throw new Error("DNI_REQUIRED");
    if (user.payoutUpdatedAt && now - user.payoutUpdatedAt < cfg.payoutChangeCooldownHours * 3600 * 1000) {
      throw new Error("PAYOUT_COOLDOWN");
    }
    const open = await tx.walletMove.count({ where: { userId, kind: "WITHDRAW", status: { in: ["PENDING", "APPROVED"] } } });
    if (open > 0) throw new Error("WITHDRAW_PENDING");

    const { balanceCents, withdrawableCents } = await walletBalances(userId, tx, now);
    if (balanceCents < 0) throw new Error("NEGATIVE_BALANCE");
    if (withdrawableCents < cfg.minWithdrawCents) throw new Error("INSUFFICIENT_BALANCE");

    const since = new Date(now.getTime() - 24 * 3600 * 1000);
    const today = await tx.walletMove.aggregate({
      where: { userId, kind: "WITHDRAW", status: LIVE, createdAt: { gte: since } },
      _sum: { amountCents: true },
    });
    const room = cfg.dailyWithdrawLimitCents - (today._sum.amountCents || 0);
    const amount = Math.min(withdrawableCents, room);
    if (amount < cfg.minWithdrawCents) throw new Error("DAILY_LIMIT");

    const move = await tx.walletMove.create({
      data: {
        userId,
        kind: "WITHDRAW",
        amountCents: amount,
        status: "PENDING",
        payoutAccount: user.payoutAccount,
        note: user.payoutHolder ? `Titular: ${user.payoutHolder}` : null,
      },
    });
    return { move };
  });
}

/**
 * Admin resuelve un retiro. Montos grandes necesitan dos admins distintos:
 * el primero lo deja APPROVED y el segundo lo marca PAID.
 */
export async function resolveWithdraw({ moveId, adminId, adminRole, action, note, now = new Date() }) {
  const cfg = walletConfig();
  const isSuper = String(adminRole || "").toUpperCase() === "SUPERADMIN";
  return serial(async (tx) => {
    const m = await tx.walletMove.findUnique({ where: { id: moveId } });
    if (!m || m.kind !== "WITHDRAW" || !["PENDING", "APPROVED"].includes(m.status)) throw new Error("NOT_OPEN");
    if (m.userId === adminId) throw new Error("SELF_APPROVAL"); // nadie aprueba su propio retiro

    if (action === "REJECT") {
      await tx.walletMove.update({
        where: { id: moveId },
        data: { status: "REJECTED", note: note || "Rechazado", resolvedById: adminId, resolvedAt: now },
      });
      return { status: "REJECTED", move: m };
    }

    const needsTwo = m.amountCents >= cfg.dualApprovalFromCents;
    // Un admin (no superadmin) solo puede dar la primera firma
    if (!isSuper) {
      if (m.status !== "PENDING") throw new Error("SUPERADMIN_REQUIRED");
      await tx.walletMove.update({ where: { id: moveId }, data: { status: "APPROVED", approvedById: adminId, approvedAt: now } });
      return { status: "APPROVED", move: m };
    }
    // Superadmin: montos grandes necesitan antes la firma de OTRA persona
    if (needsTwo && (m.status !== "APPROVED" || m.approvedById === adminId)) throw new Error("SECOND_ADMIN_REQUIRED");

    await tx.walletMove.update({ where: { id: moveId }, data: { status: "PAID", resolvedById: adminId, resolvedAt: now } });
    return { status: "PAID", move: m };
  });
}

/* ============================ Resumen ============================ */

export async function walletSummary(userId) {
  const cfg = walletConfig();
  const [bal, moves] = await Promise.all([
    walletBalances(userId),
    prisma.walletMove.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  return {
    ...bal,
    ticketPriceCents: ticketPriceCents(),
    chancePriceCents: chancePriceCents(),
    minWithdrawCents: cfg.minWithdrawCents,
    holdDays: cfg.holdDays,
    pendingWithdraw: moves.find((m) => m.kind === "WITHDRAW" && ["PENDING", "APPROVED"].includes(m.status)) || null,
    moves: moves.map((m) => ({
      id: m.id,
      kind: m.kind,
      credit: CREDIT_KINDS.includes(m.kind),
      amountCents: m.amountCents,
      status: m.status,
      availableAt: m.availableAt,
      note: m.note,
      createdAt: m.createdAt,
    })),
  };
}

/** Para el control diario: lo que Riftea le debe a todos los usuarios. */
export async function totalLiabilities() {
  const [c, d, pending] = await Promise.all([
    prisma.walletMove.aggregate({ where: { kind: { in: CREDIT_KINDS }, status: LIVE }, _sum: { amountCents: true } }),
    prisma.walletMove.aggregate({ where: { kind: { in: DEBIT_KINDS }, status: LIVE }, _sum: { amountCents: true } }),
    prisma.walletMove.aggregate({ where: { kind: "WITHDRAW", status: { in: ["PENDING", "APPROVED"] } }, _sum: { amountCents: true } }),
  ]);
  return {
    owedCents: (c._sum.amountCents || 0) - (d._sum.amountCents || 0),
    pendingWithdrawCents: pending._sum.amountCents || 0,
  };
}

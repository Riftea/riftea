// GET /api/me/creator-summary → resumen del creador para su tienda (solo el dueño):
// ventas, tickets regalados, sorteos activos, saldo y última actividad.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { toPublicUser, PUBLIC_USER_SELECT } from "@/lib/public-user";
import { walletBalances } from "@/services/wallet.service";
import { ticketPriceCents } from "@/lib/commerce";

const PAID = ["approved", "paid"];
const LIVE_RAFFLE = ["ACTIVE", "PUBLISHED", "READY_TO_DRAW"];

export async function GET() {
  const session = await getServerSession(authOptions);
  const me = session?.user?.id;
  if (!me) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [items, liveRaffles, pendingProducts, pendingRaffles, wallet, recentParts] = await Promise.all([
    prisma.purchaseItem.findMany({
      where: { product: { sellerId: me }, purchase: { status: { in: PAID } } },
      orderBy: { purchase: { createdAt: "desc" } },
      take: 500,
      select: {
        id: true,
        quantity: true,
        unitPrice: true,
        product: { select: { id: true, title: true } },
        purchase: { select: { createdAt: true, user: { select: PUBLIC_USER_SELECT } } },
      },
    }),
    prisma.raffle.findMany({
      where: { ownerId: me, status: { in: LIVE_RAFFLE }, listingStatus: { not: "REJECTED" } },
      select: { id: true, title: true, maxParticipants: true, _count: { select: { participations: { where: { isActive: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.product.count({ where: { sellerId: me, listingStatus: "PENDING" } }),
    prisma.raffle.count({ where: { ownerId: me, listingStatus: "PENDING", status: { in: LIVE_RAFFLE } } }),
    walletBalances(me).catch(() => null),
    prisma.participation.findMany({
      where: { raffle: { ownerId: me }, isActive: true },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        createdAt: true,
        raffle: { select: { id: true, title: true } },
        ticket: { select: { user: { select: PUBLIC_USER_SELECT } } },
      },
    }),
  ]);

  const tp = ticketPriceCents() || 1;
  let totalCents = 0;
  let monthCents = 0;
  let units = 0;
  let ticketsGifted = 0;
  const buyers = new Set();
  for (const it of items) {
    const amount = it.unitPrice * it.quantity;
    totalCents += amount;
    units += it.quantity;
    ticketsGifted += Math.ceil(Math.floor((it.unitPrice * 5) / tp) / 5) * it.quantity; // tickets (también incompletos)
    if (it.purchase.createdAt >= monthStart) monthCents += amount;
    if (it.purchase.user?.id) buyers.add(it.purchase.user.id);
  }

  // Última actividad: ventas y participaciones en mis sorteos, mezcladas por fecha
  const activity = [
    ...items.slice(0, 8).map((it) => ({
      kind: "sale",
      id: `s-${it.id}`,
      date: it.purchase.createdAt,
      who: toPublicUser(it.purchase.user),
      title: it.product?.title || "Producto",
      href: `/marketplace/${it.product?.id}`,
      amountCents: it.unitPrice * it.quantity,
    })),
    // Una fila por persona y sorteo (si usó varios tickets, se agrupan: "con 3 tickets")
    ...Object.values(
      recentParts.reduce((acc, p) => {
        const k = `${p.ticket?.user?.id || "?"}-${p.raffle?.id}`;
        if (acc[k]) acc[k].count += 1;
        else
          acc[k] = {
            kind: "ticket",
            id: `p-${p.id}`,
            date: p.createdAt,
            who: toPublicUser(p.ticket?.user),
            title: p.raffle?.title || "Sorteo",
            href: `/sorteo/${p.raffle?.id}`,
            count: 1,
          };
        return acc;
      }, {})
    ),
  ]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 8);

  return Response.json({
    ok: true,
    stats: {
      totalCents,
      monthCents,
      units,
      buyers: buyers.size,
      ticketsGifted,
      liveRaffles: liveRaffles.length,
      liveParticipations: liveRaffles.reduce((n, r) => n + r._count.participations, 0),
      pending: pendingProducts + pendingRaffles,
      withdrawableCents: wallet?.withdrawableCents ?? 0,
      onHoldCents: wallet?.onHoldCents ?? 0,
    },
    raffles: liveRaffles.map((r) => ({ id: r.id, title: r.title, count: r._count.participations, max: r.maxParticipants })),
    activity,
  });
}

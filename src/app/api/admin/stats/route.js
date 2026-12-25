export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET ?days=7|30|90 → números de la plataforma en ese período y el anterior (solo superadmin)
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

const PAID = ["approved", "paid", "completed"];
const AR = 3 * 3600 * 1000; // Argentina, UTC-3
const dayKey = (d) => new Date(new Date(d).getTime() - AR).toISOString().slice(0, 10);

export async function GET(req) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return Response.json({ ok: false }, { status: 403 });

  const days = [7, 30, 90].includes(Number(new URL(req.url).searchParams.get("days"))) ? Number(new URL(req.url).searchParams.get("days")) : 30;
  const now = Date.now();
  const from = new Date(now - days * 864e5);
  const prevFrom = new Date(now - 2 * days * 864e5);
  const inP = { gte: from };
  const inPrev = { gte: prevFrom, lt: from };

  try {
    const [sales, salesPrev, freeUnlocks, freeUnlocksPrev, usersTotal, newUsers, newUsersPrev, activeUsers, parts, partsPrev, drawn, activeRaffles, packsOpened, packsOpenedPrev, packsEarned] =
      await Promise.all([
        prisma.purchase.findMany({ where: { status: { in: PAID }, amount: { gt: 0 }, updatedAt: inP }, select: { id: true, amount: true, updatedAt: true } }),
        prisma.purchase.aggregate({ where: { status: { in: PAID }, amount: { gt: 0 }, updatedAt: inPrev }, _sum: { amount: true }, _count: true }),
        prisma.purchase.count({ where: { status: { in: PAID }, paymentMethod: "unlock_code", updatedAt: inP } }),
        prisma.purchase.count({ where: { status: { in: PAID }, paymentMethod: "unlock_code", updatedAt: inPrev } }),
        prisma.user.count(),
        prisma.user.findMany({ where: { createdAt: inP }, select: { createdAt: true } }),
        prisma.user.count({ where: { createdAt: inPrev } }),
        prisma.user.count({ where: { lastSeenAt: inP } }),
        prisma.participation.findMany({ where: { createdAt: inP }, select: { createdAt: true, raffleId: true } }),
        prisma.participation.count({ where: { createdAt: inPrev } }),
        prisma.raffle.count({ where: { drawnAt: inP } }),
        prisma.raffle.count({ where: { status: { in: ["PUBLISHED", "ACTIVE", "READY_TO_DRAW"] }, listingStatus: "APPROVED" } }),
        prisma.stickerPack.findMany({ where: { openedAt: inP }, select: { openedAt: true } }),
        prisma.stickerPack.count({ where: { openedAt: inPrev } }),
        prisma.stickerPack.count({ where: { createdAt: inP } }),
      ]);

    // Series por día
    const keys = [];
    for (let i = days - 1; i >= 0; i--) keys.push(dayKey(now - i * 864e5));
    const series = Object.fromEntries(keys.map((k) => [k, { day: k, revenue: 0, sales: 0, users: 0, chances: 0, packs: 0 }]));
    for (const s of sales) if (series[dayKey(s.updatedAt)]) (series[dayKey(s.updatedAt)].revenue += s.amount / 100), series[dayKey(s.updatedAt)].sales++;
    for (const u of newUsers) if (series[dayKey(u.createdAt)]) series[dayKey(u.createdAt)].users++;
    for (const p of parts) if (series[dayKey(p.createdAt)]) series[dayKey(p.createdAt)].chances++;
    for (const p of packsOpened) if (series[dayKey(p.openedAt)]) series[dayKey(p.openedAt)].packs++;

    // Lo más vendido del período
    const ids = sales.map((s) => s.id);
    const items = ids.length
      ? await prisma.purchaseItem.findMany({ where: { purchaseId: { in: ids } }, select: { quantity: true, unitPrice: true, productId: true, product: { select: { title: true, type: true } } } })
      : [];
    const byProduct = new Map();
    for (const it of items) {
      const p = byProduct.get(it.productId) || { id: it.productId, title: it.product?.title || "—", type: it.product?.type, units: 0, revenue: 0 };
      p.units += it.quantity || 1;
      p.revenue += ((it.unitPrice || 0) * (it.quantity || 1)) / 100;
      byProduct.set(it.productId, p);
    }
    const topProducts = [...byProduct.values()].sort((a, b) => b.revenue - a.revenue || b.units - a.units).slice(0, 6);

    // Sorteos con más chances jugadas en el período
    const byRaffle = new Map();
    for (const p of parts) byRaffle.set(p.raffleId, (byRaffle.get(p.raffleId) || 0) + 1);
    const topIds = [...byRaffle.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const raffles = topIds.length ? await prisma.raffle.findMany({ where: { id: { in: topIds.map((x) => x[0]) } }, select: { id: true, title: true, status: true } }) : [];
    const topRaffles = topIds.map(([id, n]) => ({ ...(raffles.find((r) => r.id === id) || { id, title: "—" }), chances: n }));

    // Montos en la base: centavos → acá van en pesos
    const revenue = Math.round(sales.reduce((s, x) => s + x.amount, 0) / 100);
    const prevRevenue = Math.round((salesPrev._sum.amount || 0) / 100);
    return Response.json(
      {
        ok: true,
        days,
        kpis: {
          revenue: { now: revenue, prev: prevRevenue },
          sales: { now: sales.length, prev: salesPrev._count || 0 },
          avgTicket: { now: sales.length ? Math.round(revenue / sales.length) : 0, prev: salesPrev._count ? Math.round(prevRevenue / salesPrev._count) : 0 },
          newUsers: { now: newUsers.length, prev: newUsersPrev },
          activeUsers: { now: activeUsers },
          usersTotal: { now: usersTotal },
          chances: { now: parts.length, prev: partsPrev },
          freeUnlocks: { now: freeUnlocks, prev: freeUnlocksPrev },
          packsOpened: { now: packsOpened.length, prev: packsOpenedPrev },
          packsEarned: { now: packsEarned },
          drawn: { now: drawn },
          activeRaffles: { now: activeRaffles },
        },
        series: Object.values(series),
        topProducts,
        topRaffles,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    console.error("GET /api/admin/stats", e);
    return Response.json({ ok: false, error: "No se pudieron cargar las estadísticas" }, { status: 500 });
  }
}

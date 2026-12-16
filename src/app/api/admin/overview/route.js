// GET → resumen de plataforma para el panel de administración (admin y superadmin).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { totalLiabilities } from "@/services/wallet.service";

const PAID = ["approved", "paid", "completed"];

export async function GET() {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  if (!session?.user?.id || (role !== "ADMIN" && role !== "SUPERADMIN")) {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }
  try {
    const [sales, activeRaffles, pendingPurchases, pendingListings, openReports, wallet, me] = await Promise.all([
      prisma.purchase.aggregate({ where: { status: { in: PAID } }, _sum: { amount: true }, _count: true }),
      prisma.raffle.count({ where: { status: { in: ["PUBLISHED", "ACTIVE", "READY_TO_DRAW"] }, listingStatus: "APPROVED" } }),
      prisma.purchase.count({ where: { status: "pending" } }),
      prisma.raffle.count({ where: { listingStatus: "PENDING" } }).then(async (n) => n + (await prisma.product.count({ where: { listingStatus: "PENDING", type: { not: "TICKET" } } }))),
      prisma.report.count({ where: { status: "OPEN" } }),
      totalLiabilities(),
      prisma.user.findUnique({ where: { id: session.user.id }, select: { createdAt: true } }),
    ]);
    return Response.json({
      ok: true,
      salesTotal: sales._sum.amount || 0,
      salesCount: sales._count || 0,
      activeRaffles,
      pendingPurchases,
      pendingListings,
      openReports,
      walletOwedCents: wallet.owedCents,
      walletPendingWithdrawCents: wallet.pendingWithdrawCents,
      memberSince: me?.createdAt || null,
    });
  } catch (e) {
    console.error("GET /api/admin/overview", e);
    return Response.json({ ok: false, error: "No se pudo cargar el resumen" }, { status: 500 });
  }
}

// GET ?status=OPEN|RESOLVED → lista de denuncias y pedidos de ayuda (admin y superadmin)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function GET(req) {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  if (!session?.user?.id || !["ADMIN", "SUPERADMIN"].includes(role)) {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }
  const status = new URL(req.url).searchParams.get("status") === "RESOLVED" ? "RESOLVED" : "OPEN";
  const RANK = { URGENTE: 0, ALTA: 1, NORMAL: 2, BAJA: 3 };
  const items = (
    await prisma.report.findMany({
      where: { status },
      orderBy: { createdAt: status === "OPEN" ? "asc" : "desc" },
      take: status === "OPEN" ? 1000 : 200,
    })
  )
    // Abiertos: primero lo más urgente (según el admin), después los más viejos
    .sort((a, b) => (status === "OPEN" ? (RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2) : 0));
  const raffleIds = [...new Set(items.map((r) => r.raffleId).filter(Boolean))];
  const raffles = raffleIds.length
    ? await prisma.raffle.findMany({ where: { id: { in: raffleIds } }, select: { id: true, title: true } })
    : [];
  const titles = Object.fromEntries(raffles.map((r) => [r.id, r.title]));
  const openCount = await prisma.report.count({ where: { status: "OPEN" } });
  return Response.json({
    ok: true,
    openCount,
    items: items.map((r) => ({ ...r, raffleTitle: r.raffleId ? titles[r.raffleId] || "(sorteo borrado)" : null })),
  });
}

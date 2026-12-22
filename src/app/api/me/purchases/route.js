// GET /api/me/purchases → mis compras de productos (con estado y tickets)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });

  // Pedidos de Mercado Pago que nunca se pagaron: a los 3 días se marcan vencidos y dejan de aparecer.
  // (3 días porque un pago en efectivo por Rapipago/Pago Fácil puede tardar en acreditarse.
  // Si igual llega el pago después, el aviso de Mercado Pago lo aprueba y vuelve a aparecer.)
  await prisma.purchase
    .updateMany({
      where: {
        userId: session.user.id,
        status: "pending",
        createdAt: { lt: new Date(Date.now() - 3 * 24 * 3600 * 1000) },
        OR: [{ paymentMethod: null }, { paymentMethod: { notIn: ["transfer", "transfer_sent"] } }],
      },
      data: { status: "expired" },
    })
    .catch(() => {});

  const rows = await prisma.purchase.findMany({
    where: { userId: session.user.id, items: { some: {} }, status: { in: ["pending", ...ACCESS_STATUSES] } },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      amount: true,
      status: true,
      paymentMethod: true,
      createdAt: true,
      _count: { select: { tickets: true } },
      items: {
        select: {
          quantity: true,
          product: {
            select: { id: true, title: true, type: true, coverUrl: true, category: true, filePath: true, bonusFilePath: true, externalUrl: true },
          },
        },
      },
    },
  });

  return Response.json({
    ok: true,
    items: rows.map((p) => ({
      id: p.id,
      amountCents: p.amount,
      status: p.status === "paid" || p.status === "gift" ? "approved" : p.status,
      gift: p.status === "gift",
      payUrl: p.status === "pending" && ["transfer", "transfer_sent"].includes(p.paymentMethod) ? `/pagar/${p.id}` : null,
      canRemove: p.status === "pending" && p.paymentMethod !== "transfer_sent",
      createdAt: p.createdAt,
      tickets: p._count.tickets,
      lines: p.items
        .filter((it) => it.product)
        .map((it) => ({
          quantity: it.quantity || 1,
          product: {
            id: it.product.id,
            title: it.product.title,
            type: it.product.type,
            coverUrl: it.product.coverUrl,
            category: it.product.category,
            hasFile: !!(it.product.filePath || it.product.externalUrl),
            isLink: !it.product.filePath && !!it.product.externalUrl,
            readable: /\.pdf$/i.test(it.product.filePath || ""), // se puede leer en el lector tipo libro
            playable: String(it.product.type || "").toUpperCase() === "GAME" && /\.html?$/i.test(it.product.filePath || ""),
            hasBonus: !!it.product.bonusFilePath,
          },
        })),
    })),
  });
}

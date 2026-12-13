// GET /api/me/sales → mis productos y sus ventas (pagadas)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { toPublicUser, PUBLIC_USER_SELECT } from "@/lib/public-user";

const PAID = ["approved", "paid"];

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });
  const me = session.user.id;

  const products = await prisma.product.findMany({
    where: { sellerId: me, type: { not: "TICKET" } },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, type: true, coverUrl: true, category: true, priceCents: true, isActive: true, createdAt: true, isPrivate: true, listingStatus: true, listingReason: true },
  });

  const items = await prisma.purchaseItem.findMany({
    where: { product: { sellerId: me }, purchase: { status: { in: PAID } } },
    orderBy: { purchase: { createdAt: "desc" } },
    take: 300,
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      productId: true,
      product: { select: { title: true } },
      purchase: {
        select: {
          id: true,
          createdAt: true,
          referrerId: true,
          user: { select: PUBLIC_USER_SELECT },
        },
      },
    },
  });

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const perProduct = {};
  const buyers = new Set();
  let total = 0;
  let units = 0;
  let monthTotal = 0;
  let viaReferral = 0;
  for (const it of items) {
    const amount = it.unitPrice * it.quantity;
    total += amount;
    units += it.quantity;
    if (it.purchase.user?.id) buyers.add(it.purchase.user.id);
    if (it.purchase.createdAt >= monthStart) monthTotal += amount;
    if (it.purchase.referrerId) viaReferral += 1;
    const pp = (perProduct[it.productId] ||= { units: 0, amountCents: 0 });
    pp.units += it.quantity;
    pp.amountCents += amount;
  }

  return Response.json({
    ok: true,
    stats: {
      totalCents: total,
      monthCents: monthTotal,
      units,
      buyers: buyers.size,
      sales: items.length,
      viaReferral,
    },
    products: products.map((p) => ({ ...p, sold: perProduct[p.id]?.units || 0, soldCents: perProduct[p.id]?.amountCents || 0 })),
    sales: items.map((it) => ({
      id: it.id,
      date: it.purchase.createdAt,
      productId: it.productId,
      productTitle: it.product?.title || "Producto",
      quantity: it.quantity,
      amountCents: it.unitPrice * it.quantity,
      buyer: toPublicUser(it.purchase.user),
      viaReferral: !!it.purchase.referrerId,
    })),
  });
}

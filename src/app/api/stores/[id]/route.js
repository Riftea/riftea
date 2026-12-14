// GET /api/stores/:id → tienda pública de un vendedor: datos públicos y su catálogo aprobado y público.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { PUBLIC_USER_SELECT, toPublicUser } from "@/lib/public-user";
import { publicProductWhere } from "@/lib/product-rules";

export async function GET(_req, { params }) {
  const { id } = await params;
  const sellerId = String(id || "").trim();
  if (!sellerId) return NextResponse.json({ error: "Tienda no encontrada" }, { status: 404 });

  const user = await prisma.user.findUnique({
    where: { id: sellerId },
    select: { ...PUBLIC_USER_SELECT, createdAt: true, isActive: true },
  });
  if (!user || user.isActive === false) return NextResponse.json({ error: "Tienda no encontrada" }, { status: 404 });

  const where = { ...publicProductWhere(), sellerId };
  const [items, salesCount] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 120,
      select: {
        id: true, title: true, type: true, category: true, ageRange: true, priceCents: true,
        coverUrl: true, previews: true, createdAt: true,
      },
    }),
    prisma.purchaseItem
      .count({ where: { product: { sellerId }, purchase: { status: { in: ["approved", "paid", "completed"] } } } })
      .catch(() => 0),
  ]);

  return NextResponse.json({
    seller: { ...toPublicUser(user), memberSince: user.createdAt },
    stats: { products: items.length, sales: salesCount },
    items,
  });
}

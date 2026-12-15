// GET /api/stores/:id → tienda pública de un vendedor: datos públicos y su catálogo aprobado y público.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { PUBLIC_USER_SELECT, toPublicUser } from "@/lib/public-user";
import { publicProductWhere, sellableProductWhere } from "@/lib/product-rules";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export async function GET(_req, { params }) {
  const { id } = await params;
  const sellerId = String(id || "").trim();
  if (!sellerId) return NextResponse.json({ error: "Tienda no encontrada" }, { status: 404 });

  const user = await prisma.user.findUnique({
    where: { id: sellerId },
    select: { ...PUBLIC_USER_SELECT, createdAt: true, isActive: true, bannerUrl: true, storePrivate: true },
  });
  if (!user || user.isActive === false) return NextResponse.json({ error: "Tienda no encontrada" }, { status: 404 });

  // El dueño y el superadmin ven todo lo suyo (oculto, en revisión o rechazado) con su estado
  const session = await getServerSession(authOptions).catch(() => null);
  const full =
    session?.user?.id === sellerId || String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const where = full
    ? { ...sellableProductWhere(), sellerId, isActive: true }
    : { ...publicProductWhere({ includePrivateStores: true }), sellerId };
  const [items, salesCount, raffles] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 120,
      select: {
        id: true, title: true, type: true, category: true, ageRange: true, priceCents: true,
        coverUrl: true, previews: true, createdAt: true,
        ...(full ? { isPrivate: true, listingStatus: true, listingReason: true } : {}),
      },
    }),
    prisma.purchaseItem
      .count({ where: { product: { sellerId }, purchase: { status: { in: ["approved", "paid", "completed"] } } } })
      .catch(() => 0),
    // Sorteos que organiza (solo públicos y aprobados)
    prisma.raffle
      .findMany({
        where: {
          ownerId: sellerId,
          ...(full ? {} : { isPrivate: false, listingStatus: "APPROVED" }),
          status: { in: ["ACTIVE", "PUBLISHED", "READY_TO_DRAW", "FINISHED", "COMPLETED"] },
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 12,
        select: {
          id: true, title: true, imageUrl: true, status: true, maxParticipants: true, prizeValue: true,
          ...(full ? { isPrivate: true, listingStatus: true } : {}),
          _count: { select: { participations: { where: { isActive: true } } } },
        },
      })
      .catch(() => []),
  ]);

  return NextResponse.json({
    seller: { ...toPublicUser(user), memberSince: user.createdAt, bannerUrl: user.bannerUrl || null, storePrivate: !!user.storePrivate },
    full,
    stats: {
      products: full ? items.filter((p) => !p.isPrivate && p.listingStatus === "APPROVED").length : items.length,
      sales: salesCount,
      raffles: full ? raffles.filter((r) => !r.isPrivate && r.listingStatus === "APPROVED").length : raffles.length,
    },
    items,
    raffles: raffles.map(({ _count, ...r }) => ({ ...r, participants: _count?.participations || 0 })),
  });
}

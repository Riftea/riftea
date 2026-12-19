export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { publicProductWhere } from "@/lib/product-rules";
import { PUBLIC_USER_SELECT, toPublicUser } from "@/lib/public-user";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { publicRating } from "@/lib/reviews.server";

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    const category = (searchParams.get("category") || "").trim();
    const type = (searchParams.get("type") || "").trim().toUpperCase();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "12", 10)));
    const skip = (page - 1) * limit;
    // Orden: nuevos (por defecto) | precio_asc | precio_desc
    const sort = (searchParams.get("sort") || "").trim();
    const orderBy =
      sort === "precio_asc" ? [{ priceCents: "asc" }, { createdAt: "desc" }]
      : sort === "precio_desc" ? [{ priceCents: "desc" }, { createdAt: "desc" }]
      : [{ createdAt: "desc" }];

    // Superadmin con "ver ocultos" activado: ve también los ocultos (solo por link para el resto)
    let withHidden = false;
    if (searchParams.get("ocultos") === "1") {
      const session = await getServerSession(authOptions).catch(() => null);
      withHidden = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
    }
    const base = publicProductWhere();
    if (withHidden) {
      delete base.isPrivate;
      delete base.AND; // también lo de perfiles privados
    }

    const where = {
      ...base,
      ...(category ? { category } : {}),
      AND: [...(base.AND || []), ...(type ? [{ type }] : [])],
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { description: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        select: {
          id: true,
          type: true,
          title: true,
          description: true,
          priceCents: true,
          currency: true,
          createdAt: true,
          coverUrl: true,
          category: true,
          ageRange: true,
          sellerId: true,
          isPrivate: true,
          ratingSum: true,
          ratingCount: true,
          seller: { select: PUBLIC_USER_SELECT },
        },
      }),
      prisma.product.count({ where }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    return NextResponse.json({
      items: items.map(({ seller, ratingSum, ratingCount, ...p }) => ({
        ...p,
        rating: publicRating({ ratingSum, ratingCount }),
        seller: seller ? toPublicUser(seller) : null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    });
  } catch (err) {
    console.error("GET /api/products/public error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

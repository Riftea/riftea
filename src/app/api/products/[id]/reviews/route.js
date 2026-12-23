export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET  → promedio (si hay 5+ calificaciones), la mía y si puedo calificar
// POST {rating: 1..5} → calificar o cambiar mi calificación
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { hasProductAccess, requiredKind, publicRating, MIN_PUBLIC_REVIEWS } from "@/lib/reviews.server";

async function load(id) {
  return prisma.product.findUnique({
    where: { id },
    select: { id: true, type: true, filePath: true, externalUrl: true, sellerId: true, ratingSum: true, ratingCount: true },
  });
}

async function status(product, userId) {
  const need = requiredKind(product);
  if (!userId) return { owned: false, canRate: false, need, mine: null };
  if (product.sellerId === userId) return { owned: false, canRate: false, need, mine: null, isSeller: true };
  const owned = await hasProductAccess(userId, product.id);
  const [eng, mine] = await Promise.all([
    owned
      ? prisma.productEngagement.findFirst({ where: { productId: product.id, userId, kind: need }, select: { id: true } })
      : null,
    prisma.productReview.findUnique({
      where: { productId_userId: { productId: product.id, userId } },
      select: { rating: true },
    }),
  ]);
  return { owned, canRate: owned && !!eng, need, mine: mine?.rating ?? null };
}

export async function GET(_req, { params }) {
  const id = String((await params)?.id || "");
  const product = await load(id);
  if (!product) return NextResponse.json({ ok: false }, { status: 404 });
  const session = await getServerSession(authOptions);
  const st = await status(product, session?.user?.id);
  return NextResponse.json({ ok: true, ...publicRating(product), minPublic: MIN_PUBLIC_REVIEWS, ...st });
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });
  const id = String((await params)?.id || "");
  const product = await load(id);
  if (!product) return NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const rating = Number(body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ ok: false, error: "Elegí de 1 a 5 estrellas" }, { status: 400 });
  }
  const st = await status(product, userId);
  if (!st.canRate) {
    const msg = st.isSeller
      ? "No podés calificar tu propio contenido"
      : !st.owned
      ? "Solo puede calificar quien lo tiene"
      : st.need === "READ_COMPLETE"
      ? "Terminalo de leer y después lo calificás"
      : st.need === "PLAYED"
      ? "Jugalo una vez y después lo calificás"
      : "Descargalo o abrilo y después lo calificás";
    return NextResponse.json({ ok: false, error: msg }, { status: 403 });
  }

  // Se bloquea la fila del producto y se recalcula suma y cantidad desde las calificaciones:
  // así pedidos simultáneos no pueden descuadrar el promedio (y si algo se descuadró, se corrige solo).
  const updated = await prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw`SELECT id, updated_at FROM "products" WHERE id = ${id} FOR UPDATE`;
    await tx.productReview.upsert({
      where: { productId_userId: { productId: id, userId } },
      create: { productId: id, userId, rating },
      update: { rating },
    });
    const agg = await tx.productReview.aggregate({ where: { productId: id }, _sum: { rating: true }, _count: { _all: true } });
    return tx.product.update({
      where: { id },
      data: { ratingSum: agg._sum.rating || 0, ratingCount: agg._count._all, ...(locked?.updated_at ? { updatedAt: locked.updated_at } : {}) }, // calificar no es "actualizar el contenido"
      select: { ratingSum: true, ratingCount: true },
    });
  });

  return NextResponse.json({ ok: true, mine: rating, ...publicRating(updated), minPublic: MIN_PUBLIC_REVIEWS });
}

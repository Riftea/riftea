// /api/admin/products/:id/gift → el superadmin desbloquea un contenido para otro usuario (socio, prueba).
// No es una venta: compra en $0 con estado "gift". No suma ganancias al creador ni da tickets.
//   GET            → a quién se le regaló
//   POST {email}   → regalar acceso
//   DELETE {purchaseId} → quitar el acceso regalado
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES, GIFT_STATUS } from "@/lib/purchase-access";

async function guard(params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { err: NextResponse.json({ error: "No autenticado" }, { status: 401 }) };
  if (String(session.user.role || "").toUpperCase() !== "SUPERADMIN") {
    return { err: NextResponse.json({ error: "Solo el superadmin" }, { status: 403 }) };
  }
  const id = String((await params)?.id || "");
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, title: true, type: true, sellerId: true } });
  if (!product) return { err: NextResponse.json({ error: "No encontrado" }, { status: 404 }) };
  if (product.type === "TICKET") return { err: NextResponse.json({ error: "Los tickets no se regalan desde acá" }, { status: 400 }) };
  return { session, product };
}

export async function GET(_req, { params }) {
  const g = await guard(params);
  if (g.err) return g.err;
  const rows = await prisma.purchase.findMany({
    where: { status: GIFT_STATUS, items: { some: { productId: g.product.id } } },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, createdAt: true, paymentMethod: true, user: { select: { id: true, email: true, name: true } } },
  });
  return NextResponse.json({
    ok: true,
    items: rows.map((r) => ({ purchaseId: r.id, createdAt: r.createdAt, email: r.user?.email, name: r.user?.name, viaCode: r.paymentMethod === "unlock_code" })),
  });
}

export async function POST(req, { params }) {
  const g = await guard(params);
  if (g.err) return g.err;
  const body = await req.json().catch(() => ({}));
  const email = String(body?.email || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return NextResponse.json({ error: "Poné el mail del usuario" }, { status: 400 });

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, email: true },
  });
  if (!user) return NextResponse.json({ error: "No hay ningún usuario con ese mail. Tiene que entrar a Riftea al menos una vez." }, { status: 404 });
  if (user.id === g.product.sellerId) return NextResponse.json({ error: "Es el creador del contenido: ya tiene acceso" }, { status: 400 });

  const already = await prisma.purchaseItem.findFirst({
    where: { productId: g.product.id, purchase: { userId: user.id, status: { in: ACCESS_STATUSES } } },
    select: { id: true },
  });
  if (already) return NextResponse.json({ error: "Ese usuario ya tiene acceso a este contenido" }, { status: 409 });

  const purchase = await prisma.$transaction(async (tx) => {
    const p = await tx.purchase.create({
      data: {
        userId: user.id,
        amount: 0,
        status: GIFT_STATUS,
        paymentMethod: "admin_gift",
        items: { create: { productId: g.product.id, quantity: 1, unitPrice: 0 } },
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        action: "superadmin_content_gift",
        userId: g.session.user.id,
        targetType: "product",
        targetId: g.product.id,
        newValues: { toUserId: user.id, purchaseId: p.id },
      },
    });
    await tx.notification.create({
      data: {
        userId: user.id,
        type: "PURCHASE_CONFIRMATION",
        subtype: "CONTENT_GIFT_RECEIVED",
        title: "🎁 Te desbloquearon un contenido",
        message: `Ya podés ver "${g.product.title}" en Mis compras.`,
        actionUrl: "/mis-compras",
        targets: { productId: g.product.id, purchaseId: p.id },
      },
    });
    return p;
  });

  return NextResponse.json({ ok: true, purchaseId: purchase.id });
}

export async function DELETE(req, { params }) {
  const g = await guard(params);
  if (g.err) return g.err;
  const body = await req.json().catch(() => ({}));
  const purchaseId = String(body?.purchaseId || "");
  const p = await prisma.purchase.findFirst({
    where: { id: purchaseId, status: GIFT_STATUS, items: { some: { productId: g.product.id } } },
    select: { id: true, userId: true },
  });
  if (!p) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  await prisma.$transaction([
    prisma.purchase.delete({ where: { id: p.id } }),
    prisma.auditLog.create({
      data: {
        action: "superadmin_content_gift_revoked",
        userId: g.session.user.id,
        targetType: "product",
        targetId: g.product.id,
        newValues: { toUserId: p.userId, purchaseId: p.id },
      },
    }),
  ]);
  return NextResponse.json({ ok: true });
}

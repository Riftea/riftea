export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { signedUrl, downloadName } from "@/lib/private-storage";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { recordEngagement } from "@/lib/reviews.server";

const EXPIRES = Math.max(60, parseInt(process.env.DELIVERY_URL_EXPIRES || "3600", 10)); // >= 60s

async function signIfPath(path, title = "") {
  if (!path) return null;
  return signedUrl(path, EXPIRES, { name: title ? downloadName(title, path) : "" });
}

/**
 * GET /api/me/purchases/:id/delivery
 * - Requiere sesión y ser dueño de la compra
 * - La compra debe estar 'paid'
 * - Genera/actualiza DeliveryDigital con URLs firmadas
 * - Respeta límite de descargas (downloads < maxDownloads)
 */
export async function GET(req, { params }) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id || null;
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const id = String((await params)?.id || "");
    if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

    // Traemos la compra + items + productos (para acceder a filePath/bonusFilePath)
    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: { select: { id: true, title: true, filePath: true, bonusFilePath: true, externalUrl: true } },
          },
        },
      },
    });

    if (!purchase || purchase.userId !== userId) {
      return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    }

    if (!ACCESS_STATUSES.includes(String(purchase.status))) {
      return NextResponse.json({ error: "La compra aún no está pagada" }, { status: 400 });
    }

    // Elegimos el primer item con filePath válido como entrega principal
    // ?productId= elige qué producto de la compra descargar (si hay varios)
    const wantedProductId = new URL(req.url).searchParams.get("productId");
    const pool = wantedProductId
      ? purchase.items.filter((it) => it?.product?.id === wantedProductId)
      : purchase.items;
    const firstWithFile = pool.find((it) => it?.product?.filePath || it?.product?.externalUrl);
    const firstWithBonus = pool.find((it) => it?.product?.bonusFilePath);

    if (!firstWithFile) {
      return NextResponse.json({ error: "Esta compra no tiene archivos asociados" }, { status: 400 });
    }

    // Creamos o buscamos delivery
    let delivery = await prisma.deliveryDigital.findUnique({
      where: { purchaseId: purchase.id },
    });

    if (!delivery) {
      delivery = await prisma.deliveryDigital.create({
        data: {
          purchaseId: purchase.id,
          downloads: 0,
          maxDownloads: 20, // por compra (puede tener varios productos)
        },
      });
    }

    if (delivery.downloads >= delivery.maxDownloads) {
      return NextResponse.json({ error: "Se alcanzó el límite de descargas" }, { status: 429 });
    }

    // Firmamos URLs
    // Con link externo (Mega, Drive…) se entrega ese link; si no, el archivo firmado
    const mainSignedUrl = firstWithFile.product.externalUrl
      ? firstWithFile.product.externalUrl
      : await signIfPath(firstWithFile.product.filePath, firstWithFile.product.title);
    const bonusSignedUrl = firstWithBonus ? await signIfPath(firstWithBonus.product.bonusFilePath, `${firstWithBonus.product.title} - Bonus`) : null;

    // Constancia de uso para poder calificar (los PDF cuentan recién al leerlos hasta el final)
    await recordEngagement(session.user.id, firstWithFile.product.id, "DOWNLOADED");

    // Actualizamos delivery (guardamos la última generación)
    const updated = await prisma.deliveryDigital.update({
      where: { id: delivery.id },
      data: {
        mainSignedUrl,
        bonusSignedUrl,
        downloads: { increment: 1 },
      },
      select: {
        id: true,
        downloads: true,
        maxDownloads: true,
        mainSignedUrl: true,
        bonusSignedUrl: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      ok: true,
      delivery: {
        mainUrl: updated.mainSignedUrl,
        bonusUrl: updated.bonusSignedUrl,
        downloads: updated.downloads,
        remaining: Math.max(0, updated.maxDownloads - updated.downloads),
        expiresIn: EXPIRES,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (err) {
    console.error("GET /api/me/purchases/[id]/delivery error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

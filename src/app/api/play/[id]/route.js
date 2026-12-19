export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET /api/play/:productId → el código del juego (.html) para correrlo dentro de Riftea.
// Solo para quien lo compró (o se lo regalaron), el vendedor o un admin.
// La página lo carga en un iframe aislado (sandbox sin acceso a la cuenta ni a las cookies).
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { readPrivateFile } from "@/lib/private-storage";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { isGamePath } from "@/lib/product-catalog";

export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Iniciá sesión para jugar" }, { status: 401 });

  const id = String((await params)?.id || "");
  const product = await prisma.product.findUnique({
    where: { id },
    select: { id: true, title: true, type: true, filePath: true, sellerId: true },
  });
  if (!product) return NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });
  if (String(product.type || "").toUpperCase() !== "GAME" || !isGamePath(product.filePath)) {
    return NextResponse.json({ ok: false, error: "Este contenido no es un juego" }, { status: 400 });
  }

  const role = String(session.user.role || "").toUpperCase();
  let allowed = product.sellerId === userId || role === "ADMIN" || role === "SUPERADMIN";
  if (!allowed) {
    const bought = await prisma.purchaseItem.findFirst({
      where: { productId: id, purchase: { userId, status: { in: ACCESS_STATUSES } } },
      select: { id: true },
    });
    allowed = !!bought;
  }
  if (!allowed) return NextResponse.json({ ok: false, error: "Este juego es para quienes lo compraron" }, { status: 403 });

  const buf = await readPrivateFile(product.filePath);
  if (!buf) return NextResponse.json({ ok: false, error: "No se pudo abrir el juego" }, { status: 502 });

  return NextResponse.json(
    { ok: true, title: product.title, html: buf.toString("utf8") },
    { headers: { "Cache-Control": "no-store" } }
  );
}

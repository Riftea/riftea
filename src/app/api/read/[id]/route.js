export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET /api/read/:productId → link temporal para leer el PDF dentro de Riftea.
// Solo para quien lo compró (pago aprobado), el vendedor o un admin.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { signedUrl } from "@/lib/private-storage";
import { ACCESS_STATUSES } from "@/lib/purchase-access";

export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Iniciá sesión para leer" }, { status: 401 });

  const id = String((await params)?.id || "");
  const product = await prisma.product.findUnique({
    where: { id },
    select: { id: true, title: true, type: true, filePath: true, sellerId: true },
  });
  if (!product) return NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });

  const role = String(session.user.role || "").toUpperCase();
  let allowed = product.sellerId === userId || role === "ADMIN" || role === "SUPERADMIN";
  if (!allowed) {
    const bought = await prisma.purchaseItem.findFirst({
      where: { productId: id, purchase: { userId, status: { in: ACCESS_STATUSES } } },
      select: { id: true },
    });
    allowed = !!bought;
  }
  if (!allowed) return NextResponse.json({ ok: false, error: "Este contenido es para quienes lo compraron" }, { status: 403 });

  if (!product.filePath || !/\.pdf$/i.test(product.filePath)) {
    return NextResponse.json({ ok: false, error: "Este contenido no es un PDF: se descarga desde Mis compras." }, { status: 400 });
  }

  const url = await signedUrl(product.filePath, 1800);
  return NextResponse.json(
    { ok: true, url, title: product.title, type: product.type },
    { headers: { "Cache-Control": "no-store" } }
  );
}

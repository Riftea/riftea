export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST { hidden: true|false } → el superadmin oculta un contenido de Riftea (o lo vuelve a mostrar).
// Oculto = no aparece en ningún lado ni se puede comprar; quien ya lo tiene lo sigue usando.
// El vendedor no lo puede volver a activar (marca "admin_hidden:<id>" en settings, sin tabla nueva).
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return Response.json({ ok: false, error: "Solo el superadmin" }, { status: 403 });
  const id = String((await params)?.id || "");
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, title: true, sellerId: true, updatedAt: true } });
  if (!product) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const hidden = body.hidden === true;
  const key = `admin_hidden:${id}`;
  await prisma.$transaction([
    prisma.product.update({ where: { id }, data: { isActive: !hidden, updatedAt: product.updatedAt } }),
    hidden
      ? prisma.setting.upsert({ where: { key }, update: { value: "1" }, create: { key, value: "1" } })
      : prisma.setting.deleteMany({ where: { key } }),
    prisma.auditLog.create({
      data: { action: hidden ? "product_hidden_by_admin" : "product_unhidden_by_admin", userId: session.user.id, targetType: "product", targetId: id },
    }),
  ]);
  if (product.sellerId && product.sellerId !== session.user.id) {
    await prisma.notification
      .create({
        data: {
          userId: product.sellerId,
          type: "SYSTEM_ALERT",
          title: hidden ? "Bloqueamos uno de tus contenidos" : "Desbloqueamos tu contenido",
          message: hidden
            ? `"${product.title}" fue bloqueado por Riftea: ya no aparece ni se puede comprar. Quienes lo compraron lo siguen teniendo. Si tenés dudas, escribinos.`
            : `"${product.title}" ya no está bloqueado.`,
        },
      })
      .catch(() => {});
  }
  return Response.json({ ok: true, hidden });
}

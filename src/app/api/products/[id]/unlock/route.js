export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET → { hasCode }: si este contenido se puede desbloquear con un código
// POST { code } → si el código es correcto, el contenido queda desbloqueado gratis, igual que un regalo
// del superadmin (sin tickets ni ganancia para nadie). Aparece en la lista de desbloqueados del superadmin,
// que lo puede quitar. Máximo 8 intentos fallidos por hora por persona.
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { getUnlockCode, normCode } from "@/lib/unlock-code.server";
import { claimPrizeCode, hasPrizeCodes } from "@/lib/prize-code.server";

const MAX_FAILS = 8;

export async function GET(_req, { params }) {
  const id = String((await params)?.id || "");
  const hasCode = !!(await getUnlockCode(id)) || (await hasPrizeCodes(id));
  return Response.json({ ok: true, hasCode }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ ok: false, error: "Iniciá sesión para usar un código" }, { status: 401 });
  const id = String((await params)?.id || "");
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, title: true, type: true, sellerId: true } });
  if (!product || product.type === "TICKET") return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });

  const real = await getUnlockCode(id);

  const fails = await prisma.auditLog.count({
    where: { action: "unlock_code_fail", userId, createdAt: { gte: new Date(Date.now() - 3600 * 1000) } },
  });
  if (fails >= MAX_FAILS) return Response.json({ ok: false, error: "Probaste muchas veces. Esperá una hora." }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const ownedNow =
    product.sellerId === userId ||
    !!(await prisma.purchaseItem.findFirst({ where: { productId: id, purchase: { userId, status: { in: ACCESS_STATUSES } } }, select: { id: true } }));
  if (ownedNow) return Response.json({ ok: true, already: true });
  // Raspadita: código de un solo uso
  const prize = !(real && normCode(body.code) === real) && (await claimPrizeCode(body.code, id, userId));
  if (!prize && (!real || normCode(body.code) !== real)) {
    await prisma.auditLog.create({ data: { action: "unlock_code_fail", userId, targetType: "product", targetId: id } }).catch(() => {});
    return Response.json({ ok: false, error: "Ese código no es correcto" }, { status: 400 });
  }

  if (product.sellerId === userId) return Response.json({ ok: true, already: true });
  const already = await prisma.purchaseItem.findFirst({
    where: { productId: id, purchase: { userId, status: { in: ACCESS_STATUSES } } },
    select: { id: true },
  });
  if (already) return Response.json({ ok: true, already: true });

  await prisma.$transaction(async (tx) => {
    const p = await tx.purchase.create({
      data: {
        userId,
        amount: 0,
        status: "gift",
        paymentMethod: "unlock_code",
        items: { create: { productId: id, quantity: 1, unitPrice: 0 } },
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: { action: "content_unlock_code", userId, targetType: "product", targetId: id, newValues: { purchaseId: p.id } },
    });
  });
  return Response.json({ ok: true });
}

// GET /api/me/owned → ids de productos que ya compré (pagados)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: true, productIds: [] });
  const rows = await prisma.purchaseItem.findMany({
    where: { purchase: { userId: session.user.id, status: { in: ACCESS_STATUSES } } },
    select: { productId: true },
    distinct: ["productId"],
  });
  return Response.json({ ok: true, productIds: rows.map((r) => r.productId) });
}

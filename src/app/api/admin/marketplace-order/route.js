export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET → contenidos públicos en el orden actual del marketplace + cuáles están fijados
// PUT { pinned, order } → guarda el orden (solo superadmin)
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { publicProductWhere } from "@/lib/product-rules";
import { getMarketplaceOrder, saveMarketplaceOrder, arrange } from "@/lib/marketplace-order.server";

async function isSuper() {
  const session = await getServerSession(authOptions);
  return String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
}

export async function GET() {
  if (!(await isSuper())) return Response.json({ ok: false }, { status: 403 });
  const [rows, cfg] = await Promise.all([
    prisma.product.findMany({
      where: publicProductWhere(),
      select: { id: true, title: true, type: true, coverUrl: true, priceCents: true, createdAt: true },
      take: 2000,
    }),
    getMarketplaceOrder(),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const pinnedSet = new Set(cfg.pinned);
  const items = arrange(rows, cfg).map((id) => ({ ...byId.get(id), pinned: pinnedSet.has(id) }));
  return Response.json({ ok: true, items });
}

export async function PUT(req) {
  if (!(await isSuper())) return Response.json({ ok: false }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.order) || !Array.isArray(body.pinned)) {
    return Response.json({ ok: false, error: "Datos inválidos" }, { status: 400 });
  }
  await saveMarketplaceOrder({ pinned: body.pinned, order: body.order });
  return Response.json({ ok: true });
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET → pedidos por transferencia pendientes (solo superadmin)
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { transferAmountCents, transferExpiresAt, expireOldTransfers } from "@/services/transfer.service";
import { receiptCounts } from "@/services/transfer-receipt.service";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return Response.json({ ok: false }, { status: 403 });
  await expireOldTransfers().catch(() => {});
  const rows = await prisma.purchase.findMany({
    where: { status: "pending", paymentMethod: { in: ["transfer", "transfer_sent"] } },
    orderBy: [{ paymentMethod: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      id: true, amount: true, paymentMethod: true, paymentId: true, createdAt: true,
      user: { select: { name: true, email: true } },
      items: { select: { quantity: true, product: { select: { title: true } } } },
    },
  });
  const receipts = await receiptCounts(rows.map((p) => p.id)).catch(() => new Map());
  return Response.json({
    ok: true,
    items: rows.map((p) => ({
      receipts: receipts.get(p.id) || 0,
      id: p.id,
      code: p.id.slice(-6).toUpperCase(),
      amountCents: transferAmountCents(p),
      sent: p.paymentMethod === "transfer_sent",
      createdAt: p.createdAt,
      expiresAt: transferExpiresAt(p),
      buyer: p.user ? { name: p.user.name, email: p.user.email } : null,
      items: p.items.map((i) => ({ title: i.product?.title, quantity: i.quantity })),
    })),
  });
}

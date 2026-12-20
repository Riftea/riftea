export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET  → datos para transferir (monto exacto, alias, titular, vencimiento, estado)
// POST → "Ya transferí": avisa al superadmin para que lo confirme
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import {
  transferConfig, isTransfer, transferAmountCents, transferExpiresAt, expireOldTransfers, notifySuperadmins,
} from "@/services/transfer.service";

async function load(id, userId) {
  const p = await prisma.purchase.findUnique({
    where: { id },
    select: {
      id: true, userId: true, amount: true, status: true, paymentMethod: true, paymentId: true, createdAt: true,
      items: { select: { quantity: true, product: { select: { id: true, title: true } } } },
    },
  });
  if (!p || p.userId !== userId || !isTransfer(p)) return null;
  return p;
}

export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false }, { status: 401 });
  await expireOldTransfers().catch(() => {});
  const p = await load(String((await params)?.id || ""), session.user.id);
  if (!p) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  const cfg = transferConfig();
  return Response.json({
    ok: true,
    id: p.id,
    code: p.id.slice(-6).toUpperCase(),
    amountCents: transferAmountCents(p),
    status: p.status,
    sent: p.paymentMethod === "transfer_sent",
    expiresAt: transferExpiresAt(p),
    alias: cfg.alias,
    holder: cfg.holder,
    bank: cfg.bank,
    items: p.items.map((i) => ({ title: i.product?.title, quantity: i.quantity })),
  });
}

export async function POST(_req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false }, { status: 401 });
  const p = await load(String((await params)?.id || ""), session.user.id);
  if (!p) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  if (p.status !== "pending") return Response.json({ ok: false, error: "Este pedido ya no está pendiente" }, { status: 409 });
  // Solo el pedido que realmente lo cambia avisa (toques repetidos o simultáneos no duplican el aviso)
  const changed = await prisma.purchase.updateMany({
    where: { id: p.id, status: "pending", paymentMethod: "transfer" },
    data: { paymentMethod: "transfer_sent" },
  });
  if (changed.count !== 1) return Response.json({ ok: true });
  const amount = (transferAmountCents(p) / 100).toLocaleString("es-AR", { minimumFractionDigits: 2 });
  await notifySuperadmins({
    title: "💸 Transferencia para confirmar",
    message: `${session.user.name || session.user.email} avisó que transfirió $${amount} (pedido ${p.id.slice(-6).toUpperCase()}).`,
    actionUrl: "/admin/pagos",
  }).catch(() => {});
  return Response.json({ ok: true });
}

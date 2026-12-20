export const runtime = "nodejs";
// POST {action: "approve" | "reject"} → el superadmin confirma (o no) que la transferencia entró.
// Aprobar hace lo mismo que un pago de Mercado Pago: entrega el contenido, los tickets y la parte del creador.
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { settlePurchase } from "@/services/payment-settle.service";
import { isTransfer } from "@/services/transfer.service";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return Response.json({ ok: false }, { status: 403 });
  const id = String((await params)?.id || "");
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || "");
  const p = await prisma.purchase.findUnique({ where: { id }, select: { id: true, userId: true, status: true, paymentMethod: true, paymentId: true } });
  if (!p || !isTransfer(p)) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });

  if (action === "approve") {
    if (!["pending", "expired"].includes(p.status)) return Response.json({ ok: false, error: "Ya no está pendiente" }, { status: 409 });
    if (p.status === "expired") await prisma.purchase.update({ where: { id }, data: { status: "pending" } });
    const r = await settlePurchase({ purchaseId: id, statusMapped: "approved", meta: { paymentMethod: "transfer", paymentId: p.paymentId } });
    if (r.justApproved) {
      await prisma.notification.create({
        data: {
          userId: p.userId,
          type: "PURCHASE_CONFIRMATION",
          subtype: "TRANSFER_APPROVED",
          title: "✅ Tu pago se confirmó",
          message: "Ya podés ver y descargar tu compra en Mis compras.",
          actionUrl: "/mis-compras",
        },
      }).catch(() => {});
    }
    await prisma.auditLog.create({
      data: { action: "transfer_approved", userId: session.user.id, targetType: "purchase", targetId: id },
    }).catch(() => {});
    return Response.json({ ok: true });
  }

  if (action === "reject") {
    if (p.status !== "pending" && p.status !== "expired") return Response.json({ ok: false, error: "Ya no está pendiente" }, { status: 409 });
    await prisma.purchase.update({ where: { id }, data: { status: "rejected" } });
    await prisma.notification.create({
      data: {
        userId: p.userId,
        type: "SYSTEM_ALERT",
        subtype: "TRANSFER_REJECTED",
        title: "No encontramos tu transferencia",
        message: "Revisá que hayas transferido el monto exacto. Si ya pagaste, escribinos desde Ayuda con el comprobante.",
        actionUrl: "/ayuda",
      },
    }).catch(() => {});
    await prisma.auditLog.create({
      data: { action: "transfer_rejected", userId: session.user.id, targetType: "purchase", targetId: id },
    }).catch(() => {});
    return Response.json({ ok: true });
  }
  return Response.json({ ok: false, error: "Acción inválida" }, { status: 400 });
}

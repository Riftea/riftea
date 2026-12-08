// src/app/api/checkout/confirm/route.js
// POST { paymentId } → cuando el comprador vuelve de Mercado Pago, consultamos el pago
// directamente a MP y acreditamos la compra. Respaldo del webhook (y lo que hace
// funcionar la compra en local, donde el webhook no puede llegar).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { settleFromPaymentId } from "@/services/payment-settle.service";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const paymentId = String(body?.paymentId || "").trim();
  if (!/^\d{1,30}$/.test(paymentId)) {
    return Response.json({ ok: false, error: "payment_id inválido" }, { status: 400 });
  }

  try {
    const result = await settleFromPaymentId(paymentId);
    if (!result.purchase) {
      return Response.json({ ok: false, error: "No encontramos la compra de ese pago" }, { status: 404 });
    }
    // Solo el dueño de la compra ve el resultado (la acreditación igual es correcta: la decide MP)
    if (result.purchase.userId !== session.user.id) {
      return Response.json({ ok: false, error: "Ese pago no es tuyo" }, { status: 403 });
    }
    const tickets = await prisma.ticket.count({ where: { purchaseId: result.purchase.id } });
    return Response.json({ ok: true, status: result.status, tickets });
  } catch (e) {
    console.error("POST /api/checkout/confirm error:", e);
    return Response.json({ ok: false, error: "No se pudo verificar el pago con Mercado Pago" }, { status: 502 });
  }
}

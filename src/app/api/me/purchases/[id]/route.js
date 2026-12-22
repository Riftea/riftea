export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// DELETE /api/me/purchases/:id → el comprador quita un pedido que no pagó.
// No se borra la fila (queda el historial): pasa a "cancelled" y deja de aparecer en Mis compras.
// Si después igual entrara un pago de Mercado Pago por ese pedido, se aprueba igual (no se pierde plata).
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export async function DELETE(_req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });
  const id = String((await params)?.id || "");
  const p = await prisma.purchase.findUnique({ where: { id }, select: { userId: true, status: true, paymentMethod: true } });
  if (!p || p.userId !== session.user.id) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  if (p.paymentMethod === "transfer_sent") {
    return Response.json({ ok: false, error: "Ya avisaste que transferiste: lo estamos revisando. Si fue un error, escribinos." }, { status: 409 });
  }
  // Atómico: solo si sigue sin pagar (si justo se aprobó, no se toca)
  const r = await prisma.purchase.updateMany({
    where: { id, userId: session.user.id, status: { in: ["pending", "expired"] }, NOT: { paymentMethod: "transfer_sent" } },
    data: { status: "cancelled" },
  });
  if (!r.count) return Response.json({ ok: false, error: "Este pedido ya no se puede quitar" }, { status: 409 });
  return Response.json({ ok: true });
}

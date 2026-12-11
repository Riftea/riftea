// PATCH { status: "PAID" | "REJECTED", note? } → resolver pedido de transferencia
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  if (!["ADMIN", "SUPERADMIN"].includes(role)) return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const status = b?.status === "PAID" ? "PAID" : b?.status === "REJECTED" ? "REJECTED" : null;
  if (!status) return Response.json({ ok: false, error: "Estado inválido" }, { status: 400 });
  // Solo se resuelve si sigue pendiente (evita doble pago)
  const r = await prisma.walletMove.updateMany({
    where: { id, kind: "WITHDRAW", status: "PENDING" },
    data: { status, note: b?.note ? String(b.note).slice(0, 300) : null, resolvedById: session.user.id, resolvedAt: new Date() },
  });
  if (r.count !== 1) return Response.json({ ok: false, error: "Ya estaba resuelto." }, { status: 409 });
  const move = await prisma.walletMove.findUnique({ where: { id } });
  const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(move.amountCents / 100);
  await prisma.notification.create({
    data: {
      userId: move.userId,
      type: "SYSTEM_ALERT",
      subtype: status === "PAID" ? "WITHDRAW_PAID" : "WITHDRAW_REJECTED",
      title: status === "PAID" ? "💸 Te transferimos tu saldo" : "Transferencia rechazada",
      message:
        status === "PAID"
          ? `Te enviamos ${pesos} a tu cuenta.`
          : `No pudimos transferirte ${pesos}${move.note ? `: ${move.note}` : ""}. El saldo volvió a tu cuenta.`,
      actionUrl: "/referidos",
    },
  });
  return Response.json({ ok: true });
}

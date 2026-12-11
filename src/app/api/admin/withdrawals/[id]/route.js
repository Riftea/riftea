// PATCH { action: "PAY" | "REJECT", note? } → resolver pedido de transferencia
// Montos grandes: hacen falta dos admins distintos (el 1º aprueba, el 2º marca pagado).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { resolveWithdraw } from "@/services/wallet.service";

const ERR = {
  NOT_OPEN: [409, "Ese pedido ya estaba resuelto."],
  SELF_APPROVAL: [403, "No podés aprobar tu propio retiro."],
  SECOND_ADMIN_REQUIRED: [403, "Este monto necesita antes la aprobación de OTRO admin."],
  SUPERADMIN_REQUIRED: [403, "Ya tiene tu aprobación: el pago lo confirma el superadmin."],
};

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  if (!["ADMIN", "SUPERADMIN"].includes(role)) return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const action = b?.action === "REJECT" || b?.status === "REJECTED" ? "REJECT" : "PAY";
  try {
    const r = await resolveWithdraw({ moveId: id, adminId: session.user.id, adminRole: role, action, note: b?.note ? String(b.note).slice(0, 300) : null });
    await prisma.auditLog
      .create({
        data: {
          action: `WITHDRAW_${r.status}`,
          userId: session.user.id,
          targetType: "wallet_move",
          targetId: id,
          newValues: { amountCents: r.move.amountCents, forUser: r.move.userId, note: b?.note || null },
        },
      })
      .catch(() => {});
    if (r.status !== "APPROVED") {
      const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(r.move.amountCents / 100);
      await prisma.notification.create({
        data: {
          userId: r.move.userId,
          type: "SYSTEM_ALERT",
          subtype: r.status === "PAID" ? "WITHDRAW_PAID" : "WITHDRAW_REJECTED",
          title: r.status === "PAID" ? "💸 Te transferimos tu saldo" : "Transferencia rechazada",
          message:
            r.status === "PAID"
              ? `Te enviamos ${pesos} a tu cuenta.`
              : `No pudimos transferirte ${pesos}${b?.note ? `: ${b.note}` : ""}. El saldo volvió a tu billetera.`,
          actionUrl: "/billetera",
        },
      });
    }
    return Response.json({ ok: true, status: r.status });
  } catch (e) {
    const [code, msg] = ERR[e?.message] || [500, "No se pudo resolver."];
    if (code === 500) console.error("withdraw resolve error:", e);
    return Response.json({ ok: false, error: msg }, { status: code });
  }
}

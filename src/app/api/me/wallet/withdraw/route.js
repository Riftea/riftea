// POST → pedir transferencia de todo el saldo (lo procesa un admin)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { requestWithdraw } from "@/services/wallet.service";

const ERR = {
  PAYOUT_REQUIRED: "Cargá tu CBU/CVU o alias en Mi perfil para poder retirar.",
  WITHDRAW_PENDING: "Ya tenés una transferencia en curso.",
  INSUFFICIENT_BALANCE: "El mínimo para retirar es $10.000.",
};

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });
  try {
    const r = await requestWithdraw(session.user.id);
    // Aviso a admins
    try {
      const admins = await prisma.user.findMany({ where: { role: { in: ["ADMIN", "SUPERADMIN"] } }, select: { id: true } });
      if (admins.length) {
        await prisma.notification.createMany({
          data: admins.map((a) => ({
            userId: a.id,
            type: "SYSTEM_ALERT",
            subtype: "WITHDRAW_REQUESTED",
            title: "💸 Pedido de transferencia",
            message: "Un usuario pidió retirar su saldo de referidos.",
            actionUrl: "/admin/retiros",
          })),
        });
      }
    } catch {}
    return Response.json({ ok: true, amountCents: r.move.amountCents });
  } catch (e) {
    if (ERR[e?.message]) return Response.json({ ok: false, error: ERR[e.message] }, { status: 400 });
    console.error("withdraw error:", e);
    return Response.json({ ok: false, error: "No se pudo pedir la transferencia." }, { status: 500 });
  }
}

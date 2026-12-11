// GET ?status=PENDING|PAID|REJECTED → pedidos de transferencia (admin y superadmin)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { maskAccount } from "@/lib/ar-ids";
import { totalLiabilities, walletConfig } from "@/services/wallet.service";

export async function GET(req) {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  if (!["ADMIN", "SUPERADMIN"].includes(role)) return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  const st = new URL(req.url).searchParams.get("status") || "PENDING";
  const status = ["PENDING", "PAID", "REJECTED"].includes(st) ? st : "PENDING";
  const moves = await prisma.walletMove.findMany({
    where: { kind: "WITHDRAW", status: status === "PENDING" ? { in: ["PENDING", "APPROVED"] } : status },
    orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" },
    take: 200,
  });
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(moves.map((m) => m.userId))] } },
    select: { id: true, name: true, email: true, dni: true, payoutHolder: true, payoutAccountType: true },
  });
  const byId = Object.fromEntries(users.map((u) => [u.id, u]));
  const totals = await totalLiabilities();
  const isSuper = role === "SUPERADMIN";
  return Response.json({
    ok: true,
    isSuper,
    totals,
    dualApprovalFromCents: walletConfig().dualApprovalFromCents,
    me: session.user.id,
    items: moves.map((m) => ({
      ...m,
      // La cuenta completa solo la ve el superadmin (quien transfiere)
      payoutAccount: isSuper ? m.payoutAccount : null,
      // El admin ve la cuenta completa para transferir; el DNI enmascarado para validar titularidad
      user: byId[m.userId]
        ? {
            name: byId[m.userId].name,
            email: isSuper ? byId[m.userId].email : null,
            dniMasked: byId[m.userId].dni ? `***${String(byId[m.userId].dni).slice(-3)}` : null,
            holder: byId[m.userId].payoutHolder,
            accountType: byId[m.userId].payoutAccountType,
          }
        : null,
      payoutAccountMasked: maskAccount ? maskAccount(m.payoutAccount || "") : null,
    })),
  });
}

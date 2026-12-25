// POST { quantity } → canjear saldo por chances ($2.000 cada una)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redeemTickets } from "@/services/wallet.service";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const r = await redeemTickets(session.user.id, Number(body?.quantity) || 1);
    return Response.json({ ok: true, tickets: r.tickets.length, chances: r.chances, balanceCents: r.balance });
  } catch (e) {
    if (e?.message === "INSUFFICIENT_BALANCE") {
      return Response.json({ ok: false, error: "Todavía no te alcanza el saldo." }, { status: 400 });
    }
    console.error("redeem error:", e);
    return Response.json({ ok: false, error: "No se pudo canjear." }, { status: 500 });
  }
}

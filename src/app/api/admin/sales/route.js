export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET ?month=YYYY-MM → ventas aprobadas del mes (hora Argentina) con el reparto de cada una (solo superadmin).
// Pozo = tickets de regalo × aporte al pozo; "usado" = la parte de esos tickets que ya se jugó en un sorteo.
// Riftea = total − vendedores − referido − pozo. Lo del pozo que nunca se usa termina quedando en Riftea.
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { calcChancesFromAmount } from "@/lib/commerce";
import { BOUGHT_TICKET_POT } from "@/lib/ticket.server";

const AR_OFFSET_MS = 3 * 3600 * 1000; // Argentina, UTC-3 todo el año

function monthRange(m) {
  const now = new Date(Date.now() - AR_OFFSET_MS);
  const [y, mo] = /^\d{4}-\d{2}$/.test(m || "") ? m.split("-").map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  const from = new Date(Date.UTC(y, mo - 1, 1) + AR_OFFSET_MS);
  const to = new Date(Date.UTC(y, mo, 1) + AR_OFFSET_MS);
  return { from, to, key: `${y}-${String(mo).padStart(2, "0")}` };
}

export async function GET(req) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return Response.json({ ok: false }, { status: 403 });

  const { from, to, key } = monthRange(new URL(req.url).searchParams.get("month"));
  const rows = await prisma.purchase.findMany({
    where: { status: { in: ["approved", "paid"] }, amount: { gt: 0 }, updatedAt: { gte: from, lt: to } },
    orderBy: { updatedAt: "desc" },
    take: 1000,
    select: {
      id: true, amount: true, paymentMethod: true, updatedAt: true, referralAmount: true, referrerId: true,
      user: { select: { name: true, email: true } },
      items: { select: { quantity: true, product: { select: { title: true, seller: { select: { name: true } } } } } },
      tickets: { select: { isUsed: true } },
    },
  });

  const ids = rows.map((r) => r.id);
  const sales = ids.length
    ? await prisma.walletMove.groupBy({ by: ["sourceId"], where: { kind: "SALE", sourceId: { in: ids }, status: "DONE" }, _sum: { amountCents: true } })
    : [];
  const sellerBy = new Map(sales.map((s) => [s.sourceId, s._sum.amountCents || 0]));
  const refIds = [...new Set(rows.map((r) => r.referrerId).filter(Boolean))];
  const refs = refIds.length ? await prisma.user.findMany({ where: { id: { in: refIds } }, select: { id: true, name: true } }) : [];
  const refName = new Map(refs.map((u) => [u.id, u.name || "—"]));

  const T = { count: 0, total: 0, seller: 0, referral: 0, pot: 0, potUsed: 0, riftea: 0 };
  const items = rows.map((r) => {
    const seller = sellerBy.get(r.id) || 0;
    const referral = r.referralAmount || 0;
    const pot = Math.round((calcChancesFromAmount(r.amount) * BOUGHT_TICKET_POT * 100) / 5); // pozo por chance
    const nT = r.tickets.length;
    const potUsed = nT ? Math.round((pot * r.tickets.filter((t) => t.isUsed).length) / nT) : 0;
    const riftea = r.amount - seller - referral - pot;
    T.count++; T.total += r.amount; T.seller += seller; T.referral += referral; T.pot += pot; T.potUsed += potUsed; T.riftea += riftea;
    return {
      id: r.id,
      code: r.id.slice(-6).toUpperCase(),
      date: r.updatedAt,
      method: String(r.paymentMethod || "").startsWith("transfer") ? "Transferencia" : "Mercado Pago",
      buyer: r.user?.name || r.user?.email || "—",
      products: r.items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.product?.title || "?"}`).join(", "),
      sellers: [...new Set(r.items.map((i) => i.product?.seller?.name).filter(Boolean))].join(", "),
      referrer: r.referrerId ? refName.get(r.referrerId) || "—" : null,
      total: r.amount, seller, referral, pot, potUsed, riftea,
    };
  });
  return Response.json({ ok: true, month: key, totals: T, items });
}

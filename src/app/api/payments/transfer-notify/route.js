export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST (desde MacroDroid en el celu del superadmin) con la notificación de Personal Pay:
//   header x-riftea-key: PAY_AUTO_SECRET
//   body { title: "Recibiste $1.240,25", text: "Giaroli, Agustina te envió dinero." }
// Si el monto exacto (con centavos) coincide con UN solo pedido pendiente por transferencia, lo aprueba solo.
// Si no, avisa al superadmin para revisarlo a mano.
import crypto from "node:crypto";
import prisma from "@/lib/prisma";
import {
  parseTransferNotification, approveTransfer, transferAmountCents, notifySuperadmins,
} from "@/services/transfer.service";

const fmt = (c) => `$${(c / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function keyOk(req) {
  const secret = String(process.env.PAY_AUTO_SECRET || "");
  const got = String(req.headers.get("x-riftea-key") || "");
  if (secret.length < 20 || got.length !== secret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(secret));
}

export async function POST(req) {
  if (!keyOk(req)) return Response.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const text = `${body?.title || ""}\n${body?.text || ""}`.slice(0, 1000);
  if (!/recibiste/i.test(text)) return Response.json({ ok: true, ignored: "no es un cobro" });
  const parsed = parseTransferNotification(text);
  if (!parsed) return Response.json({ ok: true, ignored: "sin monto" });
  const { cents, payer } = parsed;

  const since = new Date(Date.now() - 7 * 86400000);
  const pending = await prisma.purchase.findMany({
    where: { status: { in: ["pending", "expired"] }, paymentMethod: { in: ["transfer", "transfer_sent"] }, createdAt: { gte: since } },
    select: { id: true, amount: true, paymentId: true, status: true },
  });
  const matches = pending.filter((p) => transferAmountCents(p) === cents);
  const who = payer ? ` de ${payer}` : "";

  if (matches.length === 1) {
    const m = matches[0];
    const r = await approveTransfer(m.id, { source: "auto", payer });
    if (r.ok) {
      await notifySuperadmins({
        title: "🤖 Pago aprobado solo",
        message: `Entró ${fmt(cents)}${who} y se aprobó el pedido ${m.id.slice(-6).toUpperCase()}.`,
        actionUrl: "/admin/pagos",
      }).catch(() => {});
    }
    return Response.json({ ok: r.ok, approved: r.ok ? m.id : null });
  }

  // La misma notificación puede llegar dos veces: si ya se aprobó hace poco ese monto, no molestar
  if (matches.length === 0) {
    const recent = await prisma.purchase.findMany({
      where: { status: "approved", paymentMethod: "transfer", updatedAt: { gte: new Date(Date.now() - 15 * 60000) } },
      select: { amount: true, paymentId: true },
    });
    if (recent.some((p) => transferAmountCents(p) === cents)) return Response.json({ ok: true, ignored: "ya aprobado" });
  }

  await notifySuperadmins({
    title: matches.length ? "⚠️ Pago para revisar" : "💸 Entró plata sin pedido",
    message: matches.length
      ? `Entró ${fmt(cents)}${who} y coincide con ${matches.length} pedidos. Aprobalo a mano.`
      : `Entró ${fmt(cents)}${who} y no hay ningún pedido pendiente con ese monto exacto.`,
    actionUrl: "/admin/pagos",
  }).catch(() => {});
  return Response.json({ ok: true, approved: null, matches: matches.length });
}

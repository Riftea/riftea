export const runtime = "nodejs";
// POST {items:[{productId, quantity}]} → crea el pedido para pagar por transferencia. Devuelve { purchaseId }.
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { resolveReferrerId } from "@/services/referral.service";
import { productRuleError, productBuyableError } from "@/lib/product-rules";
import { checkoutMethod, pickUniqueCents, lockTransferAmount } from "@/services/transfer.service";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Iniciá sesión para comprar" }, { status: 401 });
  if (checkoutMethod() !== "transfer") return Response.json({ error: "El pago por transferencia no está habilitado" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const raw = Array.isArray(body?.items) ? body.items : [];
  const wanted = new Map();
  for (const it of raw) {
    const id = String(it?.productId || "");
    const q = Number(it?.quantity) || 0;
    if (!id || !Number.isInteger(q) || q <= 0 || q > 50) return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
    wanted.set(id, Math.min(50, (wanted.get(id) || 0) + q));
  }
  if (wanted.size === 0 || wanted.size > 10) {
    return Response.json({ error: "El carrito tiene que tener entre 1 y 10 productos distintos." }, { status: 400 });
  }
  const products = await prisma.product.findMany({ where: { id: { in: [...wanted.keys()] } } });
  if (products.length !== wanted.size) return Response.json({ error: "Algún producto ya no está disponible. Revisá el carrito." }, { status: 404 });
  for (const product of products) {
    const buyErr = productBuyableError(product);
    if (buyErr) return Response.json({ error: `"${product.title}" ${buyErr}.` }, { status: 404 });
    const ruleError = productRuleError(product);
    if (ruleError) return Response.json({ error: `"${product.title}" no está disponible: ${ruleError}` }, { status: 409 });
    if (product.sellerId === userId) return Response.json({ error: `"${product.title}" es tuyo: no podés comprártelo.` }, { status: 400 });
  }
  const lines = products.map((product) => ({ product, qty: wanted.get(product.id) }));
  const amountCents = lines.reduce((s, l) => s + l.product.priceCents * l.qty, 0);
  const referrerId = await resolveReferrerId(req, userId).catch(() => null);
  const purchase = await prisma.$transaction(async (tx) => {
    await lockTransferAmount(tx, amountCents);
    const cents = await pickUniqueCents(amountCents, tx);
    if (cents == null) return null;
    return tx.purchase.create({
    data: {
      userId,
      referrerId,
      amount: amountCents,
      currency: "ARS",
      status: "pending",
      paymentMethod: "transfer",
      paymentId: `transfer:-${cents}`, // se descuentan del precio
      items: {
        create: lines.map((l) => ({ productId: l.product.id, quantity: l.qty, unitPrice: l.product.priceCents, currency: "ARS" })),
      },
    },
    select: { id: true },
    });
  });
  if (!purchase) {
    return Response.json({ error: "Hay muchos pedidos pendientes de ese monto. Probá de nuevo en un rato." }, { status: 409 });
  }
  return Response.json({ ok: true, purchaseId: purchase.id });
}

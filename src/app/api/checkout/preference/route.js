export const runtime = "nodejs";

import { isLocalOrigin, isMpTestMode } from "@/services/payment-settle.service";
import prisma from "@/lib/prisma";
import { resolveReferrerId } from "@/services/referral.service";
import { productRuleError, productBuyableError } from "@/lib/product-rules";

/**
 * POST /api/checkout/preference
 *
 * Crea una Purchase en tu DB y una Preference en Mercado Pago.
 * Devuelve { init_point, preferenceId, external_reference }.
 */
export async function POST(req) {
  try {
    if (!process.env.MP_ACCESS_TOKEN) {
      return Response.json({ error: "Falta MP_ACCESS_TOKEN" }, { status: 500 });
    }

    const body = await req.json().catch(() => ({}));
    const { buyer } = body || {};
    // Acepta varios productos: items: [{ productId, quantity }] (o el formato viejo productId + quantity)
    const rawItems = Array.isArray(body?.items) && body.items.length
      ? body.items
      : [{ productId: body?.productId, quantity: body?.quantity ?? 1 }];

    const wanted = new Map();
    for (const it of rawItems) {
      const id = String(it?.productId || "");
      const q = Number(it?.quantity) || 0;
      if (!id || !Number.isInteger(q) || q <= 0 || q > 50) {
        return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
      }
      wanted.set(id, Math.min(50, (wanted.get(id) || 0) + q));
    }
    if (wanted.size === 0 || wanted.size > 10) {
      return Response.json({ error: "El carrito tiene que tener entre 1 y 10 productos distintos." }, { status: 400 });
    }

    const products = await prisma.product.findMany({ where: { id: { in: [...wanted.keys()] } } });
    if (products.length !== wanted.size) {
      return Response.json({ error: "Algún producto ya no está disponible. Revisá el carrito." }, { status: 404 });
    }
    for (const product of products) {
      const buyErr = productBuyableError(product);
      if (buyErr) {
        return Response.json({ error: `"${product.title}" ${buyErr}.` }, { status: 404 });
      }
      const ruleError = productRuleError(product);
      if (ruleError) {
        return Response.json({ error: `"${product.title}" no está disponible: ${ruleError}` }, { status: 409 });
      }
    }
    const lines = products.map((product) => ({ product, qty: wanted.get(product.id) }));

    // Usuario (si usás NextAuth)
    let userId = null;
    try {
      const { getServerSession } = await import("next-auth");
      const { authOptions } = await import("@/lib/auth");
      const session = await getServerSession(authOptions);
      userId = session?.user?.id || null;
    } catch {}

    // Crear Purchase en DB
    const amountCents = lines.reduce((sum, l) => sum + l.product.priceCents * l.qty, 0);
    const currency = "ARS";

    const buyerId = userId ?? (await ensureGuestUser(buyer?.email));
    const own = lines.find((l) => l.product.sellerId && l.product.sellerId === buyerId);
    if (own) {
      return Response.json({ error: `"${own.product.title}" es tuyo: no podés comprártelo.` }, { status: 400 });
    }
    // Referidos: si llegó por un link ?ref=, se anota quién trajo la compra
    const referrerId = await resolveReferrerId(req, buyerId).catch(() => null);

    const purchase = await prisma.purchase.create({
      data: {
        userId: buyerId,
        referrerId,
        amount: amountCents,
        currency,
        status: "pending",
        items: {
          create: lines.map((l) => ({
            productId: l.product.id,
            quantity: l.qty,
            unitPrice: l.product.priceCents,
            currency,
          })),
        },
      },
      select: { id: true, userId: true },
    });

    const external_reference = `riftea_${purchase.id}`;

    // Construcción de URLs
    const url = new URL(req.url);
    const origin = process.env.FRONT_BASE_URL || `${url.protocol}//${url.host}`;
    const successUrl = `${origin}/marketplace?pay=success&ref=${external_reference}`;
    const failureUrl = `${origin}/marketplace?pay=failure&ref=${external_reference}`;
    const pendingUrl = `${origin}/marketplace?pay=pending&ref=${external_reference}`;
    // En local MP no puede llamar ni redirigir a localhost: se omiten y el pago
    // se confirma con /api/checkout/confirm cuando el comprador vuelve.
    const isLocal = isLocalOrigin(origin);
    const notificationUrl = isLocal ? undefined : `${origin}/api/mercadopago/webhook`;

    // Crear preferencia
    const prefPayload = {
      items: lines.map((l) => ({
        id: l.product.id,
        title: l.product.title || "Producto",
        quantity: l.qty,
        currency_id: currency,
        unit_price: Number((l.product.priceCents / 100).toFixed(2)),
      })),
      // Con credenciales de prueba no se manda el pagador real (MP no mezcla cuentas reales y de prueba)
      ...(isMpTestMode() ? {} : {
        payer: {
        email: buyer?.email || undefined,
        identification: buyer?.dni
          ? { type: "DNI", number: buyer.dni }
          : undefined,
        },
      }),
      external_reference,
      back_urls: {
        success: successUrl,
        failure: failureUrl,
        pending: pendingUrl,
      },
      auto_return: "approved",
      notification_url: notificationUrl,
      statement_descriptor: "RIFTEA",
    };

    const postPref = (payload) =>
      fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

    let resPref = await postPref(prefPayload);
    let pref = await resPref.json().catch(() => ({}));
    // Algunas cuentas rechazan auto_return con URLs locales: reintentar sin vuelta automática
    if (!resPref.ok && /auto_return|back_url/i.test(JSON.stringify(pref))) {
      const { auto_return: _omit, ...withoutAuto } = prefPayload;
      resPref = await postPref(withoutAuto);
      pref = await resPref.json().catch(() => ({}));
    }
    if (!resPref.ok) {
      console.error("MP preference error:", pref);
      await prisma.purchase.update({
        where: { id: purchase.id },
        data: { status: "rejected" },
      });
      return Response.json(
        { error: pref?.message || "No se pudo crear la preferencia" },
        { status: 502 }
      );
    }

    // Guardamos datos mínimos
    await prisma.purchase.update({
      where: { id: purchase.id },
      data: {
        paymentId: String(pref?.id || ""),
        paymentMethod: "checkout_pro",
        status: "pending",
      },
    });

    return Response.json({
      init_point: pref.init_point,
      sandbox_init_point: pref.sandbox_init_point,
      preferenceId: pref.id,
      external_reference,
    });
  } catch (e) {
    console.error("preference error:", e);
    return Response.json(
      { error: e?.message || "Error inesperado" },
      { status: 500 }
    );
  }
}

async function ensureGuestUser(email) {
  let finalEmail = email;
  if (!finalEmail) finalEmail = `guest_${Date.now()}@riftea.local`;
  const existing = await prisma.user.findUnique({
    where: { email: finalEmail },
    select: { id: true },
  });
  if (existing?.id) return existing.id;
  const created = await prisma.user.create({
    data: { email: finalEmail, isActive: true },
    select: { id: true },
  });
  return created.id;
}

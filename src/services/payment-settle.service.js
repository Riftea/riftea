// src/services/payment-settle.service.js
// Lógica común para acreditar una compra de Mercado Pago.
// La usan el webhook (MP nos avisa) y /api/checkout/confirm (el comprador vuelve de MP).
// Si llegan los dos al mismo tiempo, solo uno entrega los tickets.
import prisma from "@/lib/prisma";
import { TicketsService } from "@/services/tickets.service";
import { creditReferralForPurchase } from "@/services/referral.service";
import { creditSalesForPurchase, reverseCreditsForPurchase } from "@/services/wallet.service";

function accessToken() {
  const tok = process.env.MP_ACCESS_TOKEN;
  if (!tok) throw new Error("Falta MP_ACCESS_TOKEN en variables de entorno");
  return tok;
}

async function mpGet(path) {
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    headers: { Authorization: `Bearer ${accessToken()}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) throw new Error(data?.message || `MP GET ${path} ${res.status}`);
  return data;
}

export const fetchPaymentFromMP = (id) => mpGet(`/v1/payments/${encodeURIComponent(id)}`);
export const fetchOrderFromMP = (id) => mpGet(`/v1/orders/${encodeURIComponent(id)}`);
export const fetchMerchantOrderFromMP = (id) => mpGet(`/merchant_orders/${encodeURIComponent(id)}`);

export function mapPaymentStatusToPurchaseStatus(mpStatus) {
  const s = String(mpStatus || "").toLowerCase();
  if (["approved", "accredited"].includes(s)) return "approved";
  if (["rejected", "cancelled", "canceled"].includes(s)) return "rejected";
  if (["in_process", "pending"].includes(s)) return "pending";
  return s || "pending";
}

export function mapOrderStatusToPurchaseStatus(mpStatus) {
  const s = String(mpStatus || "").toLowerCase();
  if (["approved", "captured", "authorized"].includes(s)) return "approved";
  if (["rejected", "cancelled", "canceled"].includes(s)) return "rejected";
  if (["processing", "in_process", "pending"].includes(s)) return "pending";
  return s || "pending";
}

export async function findPurchaseByExternalReference(ref) {
  const ext = String(ref || "");
  if (!ext.startsWith("riftea_")) return null;
  const id = ext.replace("riftea_", "");
  if (!id) return null;
  return prisma.purchase.findUnique({ where: { id }, select: { id: true, userId: true, status: true } });
}

/**
 * Actualiza el estado de la compra. Si pasa a aprobada, entrega los tickets y el referido.
 * La aprobación es atómica: solo el primer pedido que la marca como "approved" entrega.
 * Devuelve { status, justApproved }.
 */
export async function settlePurchase({ purchaseId, statusMapped, meta = {} }) {
  const data = { paymentMethod: meta.paymentMethod ?? null, paymentId: meta.paymentId ?? null };

  if (statusMapped === "approved") {
    const won = await prisma.purchase.updateMany({
      where: { id: purchaseId, NOT: { status: "approved" } },
      data: { ...data, status: "approved" },
    });
    if (won.count !== 1) return { status: "approved", justApproved: false };

    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      select: { id: true, userId: true },
    });
    await TicketsService.issueGiftTicketForPurchase({
      userId: purchase.userId,
      purchaseId: purchase.id,
      notify: true,
      force: true,
    });
    await creditReferralForPurchase(purchase.id);
    await creditSalesForPurchase(purchase.id);
    return { status: "approved", justApproved: true };
  }

  // Reembolso o contracargo de una compra ya aprobada: se anulan comisiones y ventas
  if (["refunded", "charged_back"].includes(String(statusMapped))) {
    const prev = await prisma.purchase.findUnique({ where: { id: purchaseId }, select: { status: true } });
    if (prev?.status === "approved") {
      await prisma.purchase.update({ where: { id: purchaseId }, data: { ...data, status: statusMapped } });
      await reverseCreditsForPurchase(purchaseId, statusMapped === "charged_back" ? "Contracargo" : "Reembolso");
      return { status: statusMapped, justApproved: false };
    }
  }

  // Nunca se "desaprueba" una compra ya acreditada desde acá
  await prisma.purchase.updateMany({
    where: { id: purchaseId, NOT: { status: "approved" } },
    data: { ...data, status: statusMapped },
  });
  return { status: statusMapped, justApproved: false };
}

/** Consulta el pago en MP y acredita la compra correspondiente. */
export async function settleFromPaymentId(paymentId) {
  const pay = await fetchPaymentFromMP(paymentId);
  const purchase =
    (await findPurchaseByExternalReference(pay?.external_reference)) ||
    (await findPurchaseByExternalReference(pay?.order?.external_reference));
  if (!purchase) return { purchase: null, status: null, justApproved: false };
  const result = await settlePurchase({
    purchaseId: purchase.id,
    statusMapped: mapPaymentStatusToPurchaseStatus(pay?.status),
    meta: { paymentMethod: pay?.payment_method_id ?? null, paymentId: String(pay?.id || "") },
  });
  return { purchase, ...result };
}

/** true si la URL apunta a esta máquina (MP no puede llamarla ni volver solo). */
export function isLocalOrigin(origin) {
  try {
    const h = new URL(origin).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]" || h.endsWith(".localhost");
  } catch {
    return false;
  }
}

/**
 * true si las credenciales de MP son de prueba. En ese modo no se manda el email/DNI
 * del usuario real como pagador: MP rechaza mezclar una cuenta real con una de prueba.
 */
export function isMpTestMode() {
  const tok = String(process.env.MP_ACCESS_TOKEN || "");
  return tok.startsWith("TEST-") || process.env.MP_TEST_ACCOUNT_CONFIRMED === "1";
}

/**
 * Busca en MP los pagos de una compra por external_reference y la acredita.
 * Sirve cuando no llegó el webhook ni el comprador volvió desde MP (ej. en local).
 */
export async function reconcilePurchase(purchaseId) {
  const ref = `riftea_${purchaseId}`;
  const data = await mpGet(
    `/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc&limit=10`
  );
  const results = Array.isArray(data?.results) ? data.results : [];
  if (!results.length) return { status: "pending", justApproved: false, found: false };
  const best =
    results.find((r) => mapPaymentStatusToPurchaseStatus(r?.status) === "approved") || results[0];
  const res = await settlePurchase({
    purchaseId,
    statusMapped: mapPaymentStatusToPurchaseStatus(best?.status),
    meta: { paymentMethod: best?.payment_method_id ?? null, paymentId: String(best?.id || "") },
  });
  return { ...res, found: true };
}

/** Revisa en MP las compras pendientes recientes de un usuario. */
export async function reconcileUserPending(userId, { days = 7, max = 10 } = {}) {
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const pending = await prisma.purchase.findMany({
    // Las de transferencia las confirma el superadmin, no Mercado Pago
    where: { userId, status: "pending", createdAt: { gte: since }, OR: [{ paymentMethod: null }, { paymentMethod: { notIn: ["transfer", "transfer_sent"] } }] },
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: max,
  });
  let approved = 0;
  for (const p of pending) {
    try {
      const r = await reconcilePurchase(p.id);
      if (r.justApproved) approved++;
    } catch (e) {
      console.error("reconcile error:", p.id, e?.message);
    }
  }
  return { checked: pending.length, approved };
}

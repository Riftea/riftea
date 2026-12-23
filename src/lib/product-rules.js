// src/lib/product-rules.js
// Reglas de productos del marketplace:
// - No se venden "paquetes de tickets" (tipo TICKET): los tickets vienen de regalo con
//   cada producto digital.
// - El precio mínimo es el de un ticket (RAFFLES_TICKET_PRICE, ej. $10.000), así toda
//   compra da al menos 1 ticket.
import { chancePriceCents } from "@/lib/commerce";

export function productRuleError({ type, priceCents }) {
  if (String(type || "").toUpperCase() === "TICKET") {
    return "No se pueden vender paquetes de tickets: los tickets vienen de regalo con cada producto.";
  }
  const step = chancePriceCents();
  const fmt = (c) => `$${(c / 100).toLocaleString("es-AR")}`;
  if (!Number.isFinite(priceCents) || priceCents < step) {
    return `El precio mínimo de un producto es ${fmt(step)} (el valor de una chance).`;
  }
  if (priceCents % step !== 0) {
    return `El precio tiene que ir de a ${fmt(step)} (${fmt(step)}, ${fmt(step * 2)}, ${fmt(step * 3)}…): cada ${fmt(step)} es una chance.`;
  }
  return null;
}

/** Filtro de Prisma para lo que se puede vender hoy. */
export function sellableProductWhere() {
  return { type: { not: "TICKET" }, priceCents: { gte: chancePriceCents() } };
}

/** Excluye lo de vendedores con perfil privado (los productos de Riftea, sin vendedor, se ven). */
export const NOT_PRIVATE_STORE = { OR: [{ sellerId: null }, { seller: { is: { storePrivate: false } } }] };

/**
 * Lo que aparece en el marketplace: vendible, activo, aprobado por un admin, público (no oculto)
 * y de un vendedor con perfil público. includePrivateStores: para la tienda de un vendedor, que se abre por link.
 */
export function publicProductWhere({ includePrivateStores = false } = {}) {
  return {
    ...sellableProductWhere(),
    isActive: true,
    listingStatus: "APPROVED",
    isPrivate: false,
    ...(includePrivateStores ? {} : { AND: [NOT_PRIVATE_STORE] }),
  };
}

/** Se puede comprar (también los ocultos, por link) solo si está aprobado. */
export function productBuyableError(product) {
  if (!product || !product.isActive) return "ya no está disponible";
  if (product.listingStatus && product.listingStatus !== "APPROVED") return "todavía no fue aprobado";
  return null;
}

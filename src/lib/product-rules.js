// src/lib/product-rules.js
// Reglas de productos del marketplace:
// - No se venden "paquetes de tickets" (tipo TICKET): los tickets vienen de regalo con
//   cada producto digital.
// - El precio mínimo es el de un ticket (RAFFLES_TICKET_PRICE, ej. $10.000), así toda
//   compra da al menos 1 ticket.
import { ticketPriceCents } from "@/lib/commerce";

export function productRuleError({ type, priceCents }) {
  if (String(type || "").toUpperCase() === "TICKET") {
    return "No se pueden vender paquetes de tickets: los tickets vienen de regalo con cada producto.";
  }
  const min = ticketPriceCents();
  if (!Number.isFinite(priceCents) || priceCents < min) {
    return `El precio mínimo de un producto es $${(min / 100).toLocaleString("es-AR")} (el valor de un ticket).`;
  }
  return null;
}

/** Filtro de Prisma para lo que se puede vender hoy. */
export function sellableProductWhere() {
  return { type: { not: "TICKET" }, priceCents: { gte: ticketPriceCents() } };
}

/** Lo que aparece en el marketplace: vendible, activo, aprobado por un admin y público (no oculto). */
export function publicProductWhere() {
  return { ...sellableProductWhere(), isActive: true, listingStatus: "APPROVED", isPrivate: false };
}

/** Se puede comprar (también los ocultos, por link) solo si está aprobado. */
export function productBuyableError(product) {
  if (!product || !product.isActive) return "ya no está disponible";
  if (product.listingStatus && product.listingStatus !== "APPROVED") return "todavía no fue aprobado";
  return null;
}

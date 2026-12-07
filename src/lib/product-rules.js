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

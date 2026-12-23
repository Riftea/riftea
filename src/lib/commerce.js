// =============================================================
// Precio de un ticket en ARS. Se configura con RAFFLES_TICKET_PRICE (ej. 10000).
// Cada compra aprobada da floor(monto / precio) tickets.
const DEFAULT_TICKET_PRICE_ARS = 1000;

export function ticketPriceCents() {
  const raw = typeof process !== "undefined" ? process.env.RAFFLES_TICKET_PRICE : "";
  const n = Number.parseInt(String(raw || "").replace(/[_\s]/g, ""), 10);
  return (Number.isFinite(n) && n > 0 ? n : DEFAULT_TICKET_PRICE_ARS) * 100;
}

/** Compatibilidad: valor por defecto (el real sale de ticketPriceCents()) */
export const TICKETS_PER_AMOUNT_ARSCENTS = DEFAULT_TICKET_PRICE_ARS * 100;

/** Precio de UNA chance (1 ticket = 5 chances → $10.000 / 5 = $2.000). Los precios van de a esto. */
export function chancePriceCents() {
  return Math.round(ticketPriceCents() / 5);
}

/** Chances que da una compra: 1 cada $2.000 (las que no completan un ticket van en un ticket incompleto). */
export function calcChancesFromAmount(totalCents) {
  if (!Number.isFinite(totalCents) || totalCents <= 0) return 0;
  return Math.floor(totalCents / chancePriceCents());
}

/** Devuelve cuántos tickets corresponden dada una suma en centavos ARS */
export function calcTicketsFromAmount(totalCents) {
  if (!Number.isFinite(totalCents) || totalCents <= 0) return 0;
  return Math.floor(totalCents / ticketPriceCents());
}


/** Formatea ARS desde centavos */
export function formatARS(cents) {
  const v = Number(cents || 0) / 100;
  // Sin centavos cuando el monto es redondo: "$10.000" en vez de "$ 10.000,00"
  const whole = Number.isInteger(v);
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(v)
    .replace(/^\$\s/, '$');
}


/** Suma total del carrito */
export function cartTotalCents(items) {
return items.reduce((acc, it) => acc + (it.unitPrice * it.quantity), 0);
}

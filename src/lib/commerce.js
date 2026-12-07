// =============================================================
export const TICKETS_PER_AMOUNT_ARSCENTS = 1000_00; // 1000 ARS -> 1 ticket (ajustá a gusto)


/** Devuelve cuántos tickets corresponden dada una suma en centavos ARS */
export function calcTicketsFromAmount(totalCents) {
if (!Number.isFinite(totalCents) || totalCents <= 0) return 0;
return Math.floor(totalCents / TICKETS_PER_AMOUNT_ARSCENTS);
}


/** Formatea ARS desde centavos */
export function formatARS(cents) {
const v = (Number(cents || 0) / 100).toFixed(2);
return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(v);
}


/** Suma total del carrito */
export function cartTotalCents(items) {
return items.reduce((acc, it) => acc + (it.unitPrice * it.quantity), 0);
}

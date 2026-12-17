// Emisión de chances: cada ticket = CHANCES_PER_TICKET filas en "tickets", agrupadas por bundleCode.
// Cada chance tiene su propio uuid, código y firma HMAC (igual que los tickets de antes).
import "server-only";
import { generateTicketData } from "@/lib/crypto.server";
import { CHANCES_PER_TICKET } from "@/lib/chances";

/** Datos de las 5 chances de un ticket (sin guardar). */
export function chanceBundleData(userId, extra = {}) {
  const out = [];
  let bundleCode = null;
  for (let i = 1; i <= CHANCES_PER_TICKET; i++) {
    const t = generateTicketData(userId);
    bundleCode = bundleCode || t.displayCode;
    out.push({
      uuid: t.uuid,
      code: t.displayCode,
      hash: t.hmac,
      generatedAt: t.generatedAt,
      userId,
      bundleCode,
      chanceIndex: i,
      ...extra,
    });
  }
  return out;
}

/**
 * Crea `tickets` tickets (cada uno con 5 chances) dentro de una transacción.
 * extra: campos comunes { purchaseId, status, metodoPago, raffleId, ... }
 * Devuelve la lista de chances creadas (con `select`).
 */
export async function createChanceBundles(tx, userId, tickets = 1, extra = {}, select = { id: true, code: true, bundleCode: true, chanceIndex: true }) {
  const created = [];
  for (let n = 0; n < tickets; n++) {
    const rows = await tx.ticket.createManyAndReturn({
      data: chanceBundleData(userId, { status: "AVAILABLE", raffleId: null, ...extra }),
      select,
    });
    created.push(...rows);
  }
  return created;
}

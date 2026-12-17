// src/lib/ticket.server.js
import 'server-only';
import crypto from 'crypto';
import { CHANCES_PER_TICKET } from './chances';

/**
 * Obtiene una variable de entorno obligatoria y la convierte en entero > 0.
 * Si falta o es inválida, lanza un error y evita que el server arranque.
 *
 * @param {string} name - Nombre de la variable de entorno
 * @returns {number} - Valor entero > 0
 */
function requireIntEnv(name) {
  const raw = process.env?.[name];

  if (!raw) {
    throw new Error(
      `[ticket config] Falta la variable de entorno requerida: ${name}`
    );
  }

  const cleaned = String(raw).replace(/[_\s]/g, '');
  const value = Number.parseInt(cleaned, 10);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `[ticket config] Valor inválido para ${name}="${raw}". Debe ser un entero mayor a 0.`
    );
  }

  return value;
}

/* =========================
   Configuración obligatoria
   ========================= */
// Las variables de entorno siguen hablando del TICKET COMPRADO (cada $10.000 de compra):
//   RAFFLES_TICKET_PRICE = 10000, RAFFLES_POT_CONTRIBUTION_PER_TICKET = 5000.
// Cada ticket comprado son CHANCES_PER_TICKET chances, y en la base cada fila de "tickets"
// es UNA chance. Por eso, en el código, TICKET_PRICE y POT_CONTRIBUTION_PER_TICKET son
// POR CHANCE (ej. $2.000 y $1.000): así cupos, pozo y recaudación cuentan bien.
export const BOUGHT_TICKET_PRICE = requireIntEnv('RAFFLES_TICKET_PRICE');
export const BOUGHT_TICKET_POT = requireIntEnv('RAFFLES_POT_CONTRIBUTION_PER_TICKET');
export const TICKET_PRICE = Math.round(BOUGHT_TICKET_PRICE / CHANCES_PER_TICKET);
export const POT_CONTRIBUTION_PER_TICKET = Math.round(BOUGHT_TICKET_POT / CHANCES_PER_TICKET);

// Secreto usado para HMAC
const TICKET_SECRET = process.env.TICKET_SECRET;
if (!TICKET_SECRET) {
  throw new Error('[ticket config] Falta TICKET_SECRET en el entorno');
}

export const TICKET_CONSTANTS = Object.freeze({
  TICKET_PRICE,
  POT_CONTRIBUTION_PER_TICKET,
});

/* =========================
   Seguridad de tickets (HMAC)
   ========================= */

/**
 * Calcula el HMAC de un ticket.
 * 
 * @param {object} t - Ticket con al menos uuid, userId, issuedAt y nonce
 * @returns {string} firma HMAC en hex
 */
export function computeTicketHMAC(t) {
  const payload = `${t.uuid}|${t.userId}|${t.issuedAt}|${t.nonce}`;
  return crypto
    .createHmac('sha256', TICKET_SECRET)
    .update(payload)
    .digest('hex');
}

/**
 * Verifica si un ticket tiene un HMAC válido.
 * 
 * @param {object} t - Ticket desde la DB (con campos uuid, userId, issuedAt, nonce, hmac)
 * @returns {boolean} true si la firma coincide
 */
export function verifyTicketHMAC(t) {
  if (!t?.hmac) return false;
  const expected = computeTicketHMAC(t);
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(t.hmac));
}

/**
 * Genera los metadatos de emisión para un ticket nuevo.
 * 
 * @param {object} opts
 * @param {string} opts.uuid - UUID único del ticket
 * @param {string} opts.userId - Dueño del ticket
 * @returns {{issuedAt: string, nonce: string, hmac: string}}
 */
export function generateTicketIssuance({ uuid, userId }) {
  const issuedAt = new Date().toISOString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const hmac = computeTicketHMAC({ uuid, userId, issuedAt, nonce });
  return { issuedAt, nonce, hmac };
}

/*
Ejemplos de uso (solo en server):

import { TICKET_PRICE, computeTicketHMAC, verifyTicketHMAC, generateTicketIssuance } from '@/lib/ticket.server';

// Crear ticket:
const { issuedAt, nonce, hmac } = generateTicketIssuance({ uuid, userId });

// Guardar en DB junto con uuid, userId, issuedAt, nonce, hmac.

// Verificar ticket:
const valido = verifyTicketHMAC(ticket);
*/

/** Aporte al premio por ticket de un sorteo: el propio (código amigo) o el general. */
export function potForRaffle(raffle) {
  const v = Number(raffle?.potContributionPerTicket);
  return Number.isInteger(v) && v > 0 ? v : POT_CONTRIBUTION_PER_TICKET;
}

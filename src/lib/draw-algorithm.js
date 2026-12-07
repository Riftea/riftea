// src/lib/draw-algorithm.js
// Algoritmo público del sorteo. Es una función pura: con los mismos datos
// (id del sorteo, códigos de tickets y azar de drand) siempre da el mismo ranking,
// así que cualquiera puede repetir el cálculo y comprobar al ganador.
//
// Pasos:
// 1. Se ordenan los tickets por código (orden alfabético).
// 2. Se mezclan con Fisher–Yates usando HMAC-SHA256(clave = azar de drand).
// 3. El primero del resultado es el ganador; los siguientes, los suplentes.

import crypto from "node:crypto";

export const DRAW_METHOD = "drand-quicknet-v1";

function makeRandom(randomnessHex, raffleId) {
  const key = Buffer.from(String(randomnessHex), "hex");
  if (key.length === 0) throw new Error("DRAW_RANDOMNESS_INVALID");
  let counter = 0;
  // Número uniforme en [0, max) sin sesgo (muestreo con rechazo sobre 48 bits).
  return (max) => {
    const LIMIT = 2 ** 48 - (2 ** 48 % max);
    for (;;) {
      const h = crypto
        .createHmac("sha256", key)
        .update(`${DRAW_METHOD}|${raffleId}|${counter++}`)
        .digest();
      const n = h.readUIntBE(0, 6);
      if (n < LIMIT) return n % max;
    }
  };
}

/**
 * @param {{ raffleId: string, randomness: string, entries: Array<{ code: string }> }} input
 * @returns {Array} las mismas entradas ordenadas: [ganador, 2°, 3°, ...]
 */
export function computeRanking({ raffleId, randomness, entries }) {
  if (!raffleId) throw new Error("DRAW_RAFFLE_ID_REQUIRED");
  const list = [...entries].sort((a, b) =>
    String(a.code) < String(b.code) ? -1 : String(a.code) > String(b.code) ? 1 : 0
  );
  const rand = makeRandom(randomness, raffleId);
  for (let i = list.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

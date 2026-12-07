// src/lib/drand.js
// Azar público verificable de drand (red "quicknet": una ronda nueva cada 3 s).
// Nadie, ni Riftea, puede conocer ni elegir el valor de una ronda futura.
// Cualquiera puede consultar una ronda en https://api.drand.sh/<CHAIN_HASH>/public/<ronda>

import crypto from "node:crypto";

export const DRAND_CHAIN_HASH =
  "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
export const DRAND_GENESIS_TIME = 1692803367; // segundos (unix)
export const DRAND_PERIOD = 3; // segundos

const RELAYS = [
  "https://api.drand.sh",
  "https://drand.cloudflare.com",
  "https://api2.drand.sh",
  "https://api3.drand.sh",
];

/** Ronda vigente en una fecha (la última publicada a esa hora). */
export function roundAt(date = new Date()) {
  const t = Math.floor(new Date(date).getTime() / 1000);
  if (t < DRAND_GENESIS_TIME) return 0;
  return Math.floor((t - DRAND_GENESIS_TIME) / DRAND_PERIOD) + 1;
}

/** Fecha en la que se publica una ronda. */
export function timeOfRound(round) {
  return new Date((DRAND_GENESIS_TIME + (round - 1) * DRAND_PERIOD) * 1000);
}

/** URL pública para que cualquiera verifique una ronda. */
export function publicRoundUrl(round) {
  return `${RELAYS[0]}/${DRAND_CHAIN_HASH}/public/${round}`;
}

/**
 * Trae el valor de una ronda. Devuelve null si todavía no se publicó
 * o si ningún relay respondió. Comprueba que randomness = sha256(signature).
 */
export async function fetchDrandRound(round, { timeoutMs = 4000 } = {}) {
  if (!Number.isInteger(round) || round < 1) throw new Error("DRAND_ROUND_INVALID");
  if (Date.now() < timeOfRound(round).getTime()) return null; // todavía no existe

  for (const base of RELAYS) {
    try {
      const res = await fetch(`${base}/${DRAND_CHAIN_HASH}/public/${round}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.round !== round || typeof data?.randomness !== "string") continue;

      const expected = crypto
        .createHash("sha256")
        .update(Buffer.from(String(data.signature || ""), "hex"))
        .digest("hex");
      if (expected !== data.randomness) continue; // respuesta inconsistente

      return { round, randomness: data.randomness, signature: data.signature, relay: base };
    } catch {
      // probamos el siguiente relay
    }
  }
  return null;
}

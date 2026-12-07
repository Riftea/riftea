// scripts/verify-draw.mjs
// Verificador público: cualquiera puede comprobar que el ganador no fue elegido a mano.
//
// Uso:  node scripts/verify-draw.mjs https://tu-sitio.com <id-del-sorteo>
//
// 1. Pide a Riftea la lista de tickets y la ronda de drand del sorteo.
// 2. Pide esa ronda directamente a drand (no a Riftea).
// 3. Repite el algoritmo y compara el ranking con el publicado.

import { computeRanking } from "../src/lib/draw-algorithm.js";
import { fetchDrandRound } from "../src/lib/drand.js";

const [site, raffleId] = process.argv.slice(2);
if (!site || !raffleId) {
  console.error("Uso: node scripts/verify-draw.mjs <url-del-sitio> <id-del-sorteo>");
  process.exit(1);
}

const res = await fetch(`${site.replace(/\/$/, "")}/api/raffles/${raffleId}/draw`);
const data = await res.json();
const raffle = data?.raffle;
if (!raffle?.drawnAt || !raffle?.drandRound) {
  console.error("El sorteo todavía no se ejecutó o no usa drand.");
  process.exit(1);
}

const beacon = await fetchDrandRound(raffle.drandRound);
if (!beacon) {
  console.error("No se pudo obtener la ronda de drand.");
  process.exit(1);
}

const published = data.participants.map((p) => p.ticketCode);
const recomputed = computeRanking({
  raffleId,
  randomness: beacon.randomness,
  entries: published.map((code) => ({ code })),
}).map((e) => e.code);

const sameRandomness = beacon.randomness === raffle.drandRandomness;
const sameOrder = JSON.stringify(published) === JSON.stringify(recomputed);

console.log(`Ronda drand:       ${beacon.round}`);
console.log(`Azar coincide:     ${sameRandomness ? "SÍ" : "NO"}`);
console.log(`Ganador publicado: ${published[0]}`);
console.log(`Ganador calculado: ${recomputed[0]}`);
console.log(sameRandomness && sameOrder ? "✅ Sorteo verificado" : "❌ No coincide");
process.exit(sameRandomness && sameOrder ? 0 : 2);

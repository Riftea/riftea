// Duelo online de Pío Pop: carrera de a 2 en tiempo real, en el mismo tablero.
// Usa las mismas partidas (duel_matches), código, invitación y revancha que los otros duelos; state.kind = "pio".
// Las reglas están en pio-engine.js. Cada celu manda sus movimientos con la hora en que los hizo y el servidor
// arma la partida de verdad con los de los dos. Así cada uno ve moverse a su Pío al instante, sin esperar a internet.
//   ready → entraron los dos · play → 3, 2, 1 y corren · done

import { READY_MS, ABANDON_MS, bothIn } from "./duel";
import { pioStart, pioRun, pioSort, PIO_GOAL, PIO_FAST } from "./pio-engine";

export const PIO = "pio";
export const PIO_COUNT_MS = 3000; // cuenta regresiva
export const PIO_LATE_MS = 3000; // hasta cuánto puede tardar en llegar un movimiento
export const PIO_EARLY_MS = 500; // diferencia tolerada entre relojes
const MAX_LOG = 3000;

const sideOf = (n) => (n === 0 ? "h" : "g");

function play(st, T) {
  const moves = st.log.map(([p, to, t]) => ({ p, to, t })).sort(pioSort);
  return pioRun(pioStart(st.seed), moves, T);
}

export function pioScore(rounds = []) {
  return { h: rounds.filter((r) => r.w === "h").length, g: rounds.filter((r) => r.w === "g").length };
}

/** Agrega los movimientos de un jugador: moves = [[número, casilla, momento], …]. null si no hay nada nuevo. */
export function pioMoves(st, me, moves, now = Date.now()) {
  if (st.phase !== "play" || !Array.isArray(moves)) return null;
  const p = me === "h" ? 0 : 1;
  const clock = now - st.phaseAt;
  let ack = st.ack?.[me] || 0;
  const before = ack;
  let last = st.last?.[me] ?? -1e9;
  const log = st.log.slice();
  for (const m of moves.slice(0, 60)) {
    if (!Array.isArray(m)) continue;
    const [n, to, t] = m.map(Number);
    if (!Number.isInteger(n) || n <= ack) continue;
    ack = n;
    // Ni del futuro, ni demasiado viejo, ni más rápido de lo que se puede correr
    if (!Number.isInteger(to) || to < 0 || to > 55 || !Number.isInteger(t) || t < 0 || log.length >= MAX_LOG) continue;
    if (t > clock + PIO_EARLY_MS || t < clock - PIO_LATE_MS || t < last + PIO_FAST) continue;
    last = t;
    log.push([p, to, t]);
  }
  if (ack === before) return null;
  return { ...st, log, ack: { ...(st.ack || {}), [me]: ack }, last: { ...(st.last || {}), [me]: last } };
}

/** Avanza las fases vencidas (mismo contrato que advance() de duel.js). */
export function pioAdvance(match, now = Date.now()) {
  const st = match.state;
  if (st.phase === "ready" && bothIn(st) && now - st.phaseAt >= READY_MS) {
    // phaseAt pasa a ser la largada: el reloj de la partida arranca en 0 ahí
    const phaseAt = Math.max(st.phaseAt + READY_MS, now - 500) + PIO_COUNT_MS;
    return { state: { ...st, phase: "play", phaseAt, seed: 1 + Math.floor(Math.random() * 2e9), log: [], ack: {}, last: {} }, done: false, winner: null };
  }
  if (st.phase === "play") {
    const clock = now - st.phaseAt;
    if (clock < PIO_LATE_MS) return null;
    const S = play(st, clock);
    // Se espera un poco antes de dar el resultado, por si viene en camino un movimiento anterior del otro
    if (S.win != null && clock > S.winT + PIO_LATE_MS) {
      return { state: { ...st, phase: "done", phaseAt: now, pts: S.pts, rounds: S.order.map((p) => ({ w: sideOf(p) })) }, done: true, winner: sideOf(S.win) };
    }
  }
  return null;
}

/** ¿Ganó jugando? Si el otro casi no se movió, no hay sobre de premio. */
export function pioFairWin(st, winner) {
  const loser = winner === "h" ? 1 : 0;
  return (st.log || []).filter((m) => m[0] === loser).length >= 8;
}

/** Lo que ve cada jugador. since: cuántos movimientos ya tiene ese celu (se mandan solo los nuevos). */
export function pioView(match, me, names, now = Date.now(), since = 0) {
  const st = match.state;
  const other = me === "h" ? "g" : "h";
  const log = st.log || [];
  const from = Number.isInteger(since) && since > 0 && since <= log.length ? since : 0;
  return {
    ok: true,
    kind: PIO,
    id: match.id,
    code: match.code,
    status: match.status,
    me,
    mine: names[me],
    rival: names[other],
    phase: st.phase,
    seed: st.seed ?? null,
    clock: st.phase === "play" ? now - st.phaseAt : null,
    from,
    log: log.slice(from),
    ack: st.ack?.[me] || 0,
    now,
    leftMs: st.phase === "ready" ? Math.max(0, st.phaseAt + READY_MS - now) : null,
    score: pioScore(st.rounds),
    goal: PIO_GOAL,
    winner: match.winnerId ? (match.winnerId === match.hostId ? "h" : "g") : null,
    forfeit: st.left && st.left !== "noshow" ? (st.left === me ? "me" : "rival") : null,
    rivalAwayMs: st.seen?.[other] ? Math.max(0, now - st.seen[other]) : 0,
    abandonMs: ABANDON_MS,
    waitingRival: match.status === "playing" && st.phase === "ready" && !bothIn(st),
    noShow: st.left === "noshow",
    looks: st.look || {},
    rematch: st.rem ? { me: !!st.rem[me], rival: !!st.rem[other], id: st.rem.id || null } : null,
  };
}

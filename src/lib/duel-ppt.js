// Duelo online de Piedra, Papel o Tiketito.
// Usa las mismas partidas (duel_matches), código e invitación que el duelo de penales; se distingue por state.kind = "ppt".
// Los dos eligen a la vez y en secreto: el servidor guarda las manos y no muestra la del rival hasta que se resuelve la ronda.
//
// Manos: 0 piedra, 1 papel, 2 tijera. Gana el primero que llega a 3 rondas; el empate no suma.
//   pick → los dos eligen (10 s + margen de red). Si uno no elige, pierde la ronda.
//   show → los dos celus muestran la jugada y arranca la ronda siguiente

import { READY_MS, ABANDON_MS, bothIn } from "./duel";

export const PPT = "ppt";
export const PPT_GOAL = 3;
export const PPT_PICK_MS = 10000;
export const PPT_GRACE_MS = 1500;
export const PPT_SHOW_MS = 3000;

/** ¿Quién gana la ronda? "h", "g" o null si empatan. Una mano null = no eligió a tiempo. */
export function roundWinner(h, g) {
  if (h == null && g == null) return null;
  if (g == null) return "h";
  if (h == null) return "g";
  const d = (h - g + 3) % 3;
  return d === 0 ? null : d === 1 ? "h" : "g";
}

export function pptScore(rounds = []) {
  return { h: rounds.filter((r) => r.w === "h").length, g: rounds.filter((r) => r.w === "g").length };
}

export function pptWinner(rounds) {
  const s = pptScore(rounds);
  return s.h >= PPT_GOAL ? "h" : s.g >= PPT_GOAL ? "g" : null;
}

function resolve(st, at) {
  const h = st.picks?.h ?? null;
  const g = st.picks?.g ?? null;
  return { ...st, rounds: [...st.rounds, { h, g, w: roundWinner(h, g) }], picks: {}, phase: "show", phaseAt: at };
}

/** Anota la mano de un jugador. Devuelve el estado nuevo, o null si ahora no puede elegir. */
export function pptPick(st, me, hand, now = Date.now()) {
  if (st.phase !== "pick" || !Number.isInteger(hand) || hand < 0 || hand > 2 || st.picks?.[me] != null) return null;
  const next = { ...st, picks: { ...(st.picks || {}), [me]: hand } };
  return next.picks.h != null && next.picks.g != null ? resolve(next, now) : next;
}

/** Avanza las fases vencidas (mismo contrato que advance() de duel.js). */
export function pptAdvance(match, now = Date.now()) {
  let st = match.state;
  if (st.phase === "ready" && !bothIn(st)) return null;
  let changed = false;
  for (let guard = 0; guard < 6; guard++) {
    if (st.phase === "ready" && now - st.phaseAt >= READY_MS) {
      st = { ...st, phase: "pick", phaseAt: st.phaseAt + READY_MS, picks: {} };
    } else if (st.phase === "pick" && now - st.phaseAt >= PPT_PICK_MS + PPT_GRACE_MS) {
      st = resolve(st, st.phaseAt + PPT_PICK_MS + PPT_GRACE_MS);
    } else if (st.phase === "show" && now - st.phaseAt >= PPT_SHOW_MS) {
      const w = pptWinner(st.rounds);
      if (w) return { state: { ...st, phase: "done", phaseAt: st.phaseAt + PPT_SHOW_MS }, done: true, winner: w };
      st = { ...st, phase: "pick", phaseAt: st.phaseAt + PPT_SHOW_MS, round: st.round + 1, picks: {} };
    } else break;
    changed = true;
  }
  return changed ? { state: st, done: false, winner: null } : null;
}

/** ¿Ganó jugando? Si el otro dejó pasar 2 rondas o más sin elegir, no hay sobre de premio. */
export function pptFairWin(rounds, winner) {
  const loser = winner === "h" ? "g" : "h";
  return rounds.filter((r) => r[loser] == null).length < 2;
}

/** Lo que ve cada jugador. De la mano del rival solo se dice si ya eligió, nunca cuál. */
export function pptView(match, me, names, now = Date.now()) {
  const st = match.state;
  const other = me === "h" ? "g" : "h";
  const len = { ready: READY_MS, pick: PPT_PICK_MS, show: PPT_SHOW_MS }[st.phase];
  return {
    ok: true,
    kind: PPT,
    id: match.id,
    code: match.code,
    status: match.status,
    me,
    mine: names[me],
    rival: names[other],
    phase: st.phase,
    round: st.round,
    now,
    leftMs: len ? Math.max(0, st.phaseAt + len - now) : null,
    myPick: st.picks?.[me] ?? null,
    rivalPicked: st.picks?.[other] != null,
    rounds: st.rounds,
    score: pptScore(st.rounds),
    goal: PPT_GOAL,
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

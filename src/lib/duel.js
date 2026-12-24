// Duelo online de penales (Pateador de Barrio).
// Todo se decide acá, en el servidor: los celus solo mandan "me tiro a la zona N" o "pateé así".
// Así nadie puede hacer trampa tocando el juego en su celu.
//
// Tanda real: patean alternado (anfitrión primero), 5 cada uno, y si empatan sigue la muerte súbita.
// Cada penal pasa por estas fases:
//   pick  → el arquero elige una de las 6 zonas (5 s + margen de red)
//   shoot → suena el silbato en el celu del que patea; tiene 12 s para patear
//   show  → los dos celus muestran la jugada (4,5 s) y arranca el penal siguiente

import { PPT, pptAdvance, pptView } from "./duel-ppt";
import { PIO, pioAdvance, pioView } from "./duel-pio";

export const PICK_MS = 5000;
export const PICK_GRACE_MS = 1500; // lo que tarda en llegar la elección por internet
export const SHOOT_MS = 12000;
export const SHOW_MS = 4500;
export const READY_MS = 3500;
export const WAIT_MS = 15 * 60 * 1000; // la invitación vence a los 15 minutos
// Salas para invitados sin cuenta (Ludo Burbuja): el link dura 2 horas. La marca "open" la pone el servidor al crear.
export const OPEN_WAIT_MS = 2 * 60 * 60 * 1000;
export const inviteMs = (state) => (state?.open === true ? OPEN_WAIT_MS : WAIT_MS);
// Abandono: cada celu "da señales" al consultar la partida. Si uno no da señales por un rato, se fue.
export const SEEN_EVERY_MS = 2000; // cada cuánto se anota que sigue conectado
export const AWAY_MS = 5000; // desde acá se le avisa al otro que se desconectó
export const ABANDON_MS = 60000; // desde acá pierde por abandono (tiempo para volver a entrar)
export const NOSHOW_MS = 120000; // si uno de los dos nunca entra, la partida se cancela sin ganador
export const HOST_AWAY_MS = 8000; // si el anfitrión no está mirando cuando entra el amigo, se le avisa
// ¿Ya entraron los dos? Hasta entonces la tanda no arranca
export const bothIn = (st) => !!(st?.seen?.h && st?.seen?.g);

// Zonas del arquero (3): izquierda, centro y derecha (de arriba a abajo)
const ZONE_NAMES = ["a la izquierda", "al centro", "a la derecha"];
export const MID_ZONE = 1;
export const zoneName = (z) => ZONE_NAMES[z] || "el medio";

// Arco en coordenadas del juego (450 × 800): palos en x 68 y 382, travesaño en y 277, línea en y 400.
export function zoneOf(x) {
  return x < 173 ? 0 : x < 277 ? 1 : 2;
}

// Número "al azar" pero fijo para cada penal (así el resultado no depende de quién lo pide)
function seeded(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

const num = (v, a, b, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d;
};

// Limpia lo que manda el celu: dónde tocó, cuánta fuerza (tiempo apretado), comba y caída
export function cleanShot(s) {
  return {
    x: num(s?.x, 20, 430, 225),
    y: num(s?.y, 150, 480, 340),
    c: num(s?.c, 0, 1.5, 0.6),
    b: num(s?.b, -190, 190, 0),
    v: num(s?.v, 0, 170, 0),
  };
}

// Dónde termina la pelota: mismas cuentas que el juego (si te pasás de fuerza sube y se abre)
export function finalPoint(matchId, round, shot) {
  const r = seeded(`${matchId}:${round}`);
  const over = Math.max(0, shot.c - 0.9);
  const fx = shot.x + (r - 0.5) * over * 70;
  const fy = shot.y - over * 300 + Math.max(0, 0.3 - shot.c) * 260;
  return { fx: Math.round(fx * 10) / 10, fy: Math.round(fy * 10) / 10 };
}

// Resultado del penal: goal | save | post | out | short
export function resolvePenalty(fx, fy, zone, c) {
  const dx = Math.abs(fx - 225);
  if ((Math.abs(dx - 157) < 9 && fy >= 270 && fy < 401) || (Math.abs(fy - 277) < 8 && dx < 163)) return "post";
  if (dx > 150 || fy < 284) return "out";
  // Tiro muy flojo o que pica antes de la línea: no llega al arco (cuenta como errado)
  if (c < 0.3 || fy > 398) return "short";
  // Ataja solo si se tiró a la zona por donde entra la pelota (así lo que se ve coincide con lo que eligió)
  return zone === zoneOf(fx, fy) ? "save" : "goal";
}

const shooterOf = (round) => (round % 2 === 0 ? "h" : "g");

export function score(rounds) {
  const s = { h: { shots: 0, goals: 0 }, g: { shots: 0, goals: 0 } };
  for (const r of rounds) {
    if (!r.res) continue;
    s[r.s].shots++;
    if (r.res === "goal") s[r.s].goals++;
  }
  return s;
}

// ¿Ya hay ganador? En los primeros 5 termina antes si a uno no le alcanza; después, muerte súbita.
export function winnerOf(rounds) {
  const s = score(rounds);
  const { h, g } = s;
  if (h.shots <= 5 && g.shots <= 5) {
    if (h.goals > g.goals + (5 - g.shots)) return "h";
    if (g.goals > h.goals + (5 - h.shots)) return "g";
    if (h.shots === 5 && g.shots === 5 && h.goals !== g.goals) return h.goals > g.goals ? "h" : "g";
    return null;
  }
  if (h.shots === g.shots && h.goals !== g.goals) return h.goals > g.goals ? "h" : "g";
  return null;
}

// kind: "ppt" = Piedra, Papel o Tiketito; "pio" = Pío Pop de a 2; sin kind = penales
export function newState(kind = null) {
  return { ...(kind ? { kind } : {}), phase: "waiting", phaseAt: Date.now(), round: 0, zone: null, rounds: [] };
}

// Avanza las fases que ya vencieron. Devuelve { state, done, winner } si cambió algo, o null.
export function advance(match, now = Date.now()) {
  if (match.status !== "playing") return null;
  if (match.state?.kind === PPT) return pptAdvance(match, now);
  if (match.state?.kind === PIO) return pioAdvance(match, now);
  let st = JSON.parse(JSON.stringify(match.state || newState()));
  if (st.phase === "ready" && !bothIn(st)) return null; // espera a que entren los dos
  let changed = false;
  for (let guard = 0; guard < 6; guard++) {
    if (st.phase === "ready" && now - st.phaseAt >= READY_MS) {
      st = { ...st, phase: "pick", phaseAt: st.phaseAt + READY_MS, zone: null };
      changed = true;
      continue;
    }
    if (st.phase === "pick" && now - st.phaseAt >= PICK_MS + PICK_GRACE_MS) {
      // No eligió a tiempo: se queda parado en el medio, abajo
      st = { ...st, phase: "shoot", phaseAt: st.phaseAt + PICK_MS + PICK_GRACE_MS, zone: st.zone ?? MID_ZONE, noPick: st.zone == null };
      changed = true;
      continue;
    }
    if (st.phase === "shoot" && now - st.phaseAt >= SHOOT_MS) {
      // No pateó a tiempo: cuenta como errado
      st.rounds = [...st.rounds, { s: shooterOf(st.round), zone: st.zone ?? MID_ZONE, res: "out", late: true }];
      st = { ...st, phase: "show", phaseAt: st.phaseAt + SHOOT_MS };
      changed = true;
      continue;
    }
    if (st.phase === "show" && now - st.phaseAt >= SHOW_MS) {
      const w = winnerOf(st.rounds);
      if (w) return { state: { ...st, phase: "done", phaseAt: st.phaseAt + SHOW_MS }, done: true, winner: w };
      st = { ...st, phase: "pick", phaseAt: st.phaseAt + SHOW_MS, round: st.round + 1, zone: null, noPick: false };
      changed = true;
      continue;
    }
    break;
  }
  return changed ? { state: st, done: false, winner: null } : null;
}

// Lo que ve cada jugador: al que patea no se le muestra dónde se tiró el arquero hasta que patea
export function view(match, me, names, now = Date.now(), since = 0) {
  if (match.state?.kind === PPT) return pptView(match, me, names, now);
  if (match.state?.kind === PIO) return pioView(match, me, names, now, since);
  const st = match.state || newState();
  const shooter = shooterOf(st.round);
  const myRole = st.phase === "waiting" ? null : shooter === me ? "shooter" : "keeper";
  const deadline =
    st.phase === "ready" ? st.phaseAt + READY_MS
    : st.phase === "pick" ? st.phaseAt + PICK_MS
    : st.phase === "shoot" ? st.phaseAt + SHOOT_MS
    : st.phase === "show" ? st.phaseAt + SHOW_MS
    : null;
  const winner = match.winnerId ? (match.winnerId === match.hostId ? "h" : "g") : null;
  return {
    ok: true,
    id: match.id,
    code: match.code,
    status: match.status,
    me,
    rival: me === "h" ? names.g : names.h,
    phase: st.phase,
    round: st.round,
    shooter,
    role: myRole,
    now,
    leftMs: deadline ? Math.max(0, deadline - now) : null,
    myPick: myRole === "keeper" ? st.zone : null,
    rounds: st.rounds,
    score: score(st.rounds),
    winner,
    forfeit: st.left ? (st.left === me ? "me" : "rival") : null, // si terminó porque alguien salió
    // Hace cuánto no da señales el rival (para avisar "se desconectó")
    rivalAwayMs: st.seen && st.seen[me === "h" ? "g" : "h"] ? Math.max(0, now - st.seen[me === "h" ? "g" : "h"]) : 0,
    abandonMs: ABANDON_MS,
    waitingRival: match.status === "playing" && st.phase === "ready" && !bothIn(st), // el rival todavía no entró
    noShow: st.left === "noshow", // se canceló porque uno nunca entró
    looks: st.look || {}, // camiseta, pelota y nombre de cada uno (la pelota es la del anfitrión)
    // Revancha: quién la pidió y, cuando la piden los dos, el id de la partida nueva
    rematch: st.rem ? { me: !!st.rem[me], rival: !!st.rem[me === "h" ? "g" : "h"], id: st.rem.id || null } : null,
  };
}

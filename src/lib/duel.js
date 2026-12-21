// Duelo online de penales (Pateador de Barrio).
// Todo se decide acá, en el servidor: los celus solo mandan "me tiro a la zona N" o "pateé así".
// Así nadie puede hacer trampa tocando el juego en su celu.
//
// Tanda real: patean alternado (anfitrión primero), 5 cada uno, y si empatan sigue la muerte súbita.
// Cada penal pasa por estas fases:
//   pick  → el arquero elige una de las 6 zonas (5 s + margen de red)
//   shoot → suena el silbato en el celu del que patea; tiene 12 s para patear
//   show  → los dos celus muestran la jugada (4,5 s) y arranca el penal siguiente

export const PICK_MS = 5000;
export const PICK_GRACE_MS = 1500; // lo que tarda en llegar la elección por internet
export const SHOOT_MS = 12000;
export const SHOW_MS = 4500;
export const READY_MS = 3500;
export const WAIT_MS = 15 * 60 * 1000; // la invitación vence a los 15 minutos

const ZONE_NAMES = ["ángulo izquierdo", "arriba al medio", "ángulo derecho", "abajo a la izquierda", "abajo al medio", "abajo a la derecha"];
export const zoneName = (z) => ZONE_NAMES[z] || "el medio";

// Arco en coordenadas del juego (450 × 800): palos en x 68 y 382, travesaño en y 277, línea en y 400.
export function zoneOf(x, y) {
  const c = x < 173 ? 0 : x < 277 ? 1 : 2;
  const r = y < 338 ? 0 : 1;
  return r * 3 + c;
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

// Resultado del penal: goal | save | post | out
export function resolvePenalty(fx, fy, zone, c) {
  const dx = Math.abs(fx - 225);
  if ((Math.abs(dx - 157) < 9 && fy >= 270 && fy < 401) || (Math.abs(fy - 277) < 8 && dx < 163)) return "post";
  if (dx > 150 || fy < 284) return "out";
  const shotZone = zoneOf(fx, Math.min(fy, 398));
  if (fy > 393) {
    // Pelota floja que llega rodando: la ataja si se tiró abajo de ese lado
    return zone === shotZone || (zone >= 3 && Math.abs((zone % 3) - (shotZone % 3)) === 0) ? "save" : "goal";
  }
  if (zone === shotZone) return "save";
  // Tiro flojo al costado de donde se tiró: llega a manotearla
  if (c < 0.45 && Math.floor(zone / 3) === Math.floor(shotZone / 3) && Math.abs((zone % 3) - (shotZone % 3)) === 1) return "save";
  return "goal";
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

export function newState() {
  return { phase: "waiting", phaseAt: Date.now(), round: 0, zone: null, rounds: [] };
}

// Avanza las fases que ya vencieron. Devuelve { state, done, winner } si cambió algo, o null.
export function advance(match, now = Date.now()) {
  if (match.status !== "playing") return null;
  let st = JSON.parse(JSON.stringify(match.state || newState()));
  let changed = false;
  for (let guard = 0; guard < 6; guard++) {
    if (st.phase === "ready" && now - st.phaseAt >= READY_MS) {
      st = { ...st, phase: "pick", phaseAt: st.phaseAt + READY_MS, zone: null };
      changed = true;
      continue;
    }
    if (st.phase === "pick" && now - st.phaseAt >= PICK_MS + PICK_GRACE_MS) {
      // No eligió a tiempo: se queda parado en el medio, abajo
      st = { ...st, phase: "shoot", phaseAt: st.phaseAt + PICK_MS + PICK_GRACE_MS, zone: st.zone ?? 4, noPick: st.zone == null };
      changed = true;
      continue;
    }
    if (st.phase === "shoot" && now - st.phaseAt >= SHOOT_MS) {
      // No pateó a tiempo: cuenta como errado
      st.rounds = [...st.rounds, { s: shooterOf(st.round), zone: st.zone, res: "out", late: true }];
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
export function view(match, me, names, now = Date.now()) {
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
    // Revancha: quién la pidió y, cuando la piden los dos, el id de la partida nueva
    rematch: st.rem ? { me: !!st.rem[me], rival: !!st.rem[me === "h" ? "g" : "h"], id: st.rem.id || null } : null,
  };
}

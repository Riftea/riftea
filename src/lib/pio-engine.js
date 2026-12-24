// Reglas del duelo de Pío Pop (de a 2), en tiempo real: los dos se mueven a la vez en el mismo tablero.
// Cuentas puras, sin nada de red ni de pantalla. La partida entera sale de una semilla y una lista de
// movimientos { p: jugador, to: casilla, t: milisegundos desde la largada }: con lo mismo, siempre da igual.
// OJO: este mismo código va copiado dentro del juego (.html). Si se cambia acá, hay que cambiarlo allá.
//
// Tablero de 7 × 8. Cada jugador (0 = anfitrión, 1 = invitado) tiene su llave (k0/k1) y su nido (n0/n1).
// Cada llave que lleva a su nido hace nacer un pollito y aparece otra. Gana el primero que junta 3.
// Los pasos son limitados. Cada uno deja un rastro en las últimas casillas que pisó: si el otro lo corta, le roba
// tantos pasos como huellas quedan desde el corte hasta la punta (cortar cerca del pollito rinde más).

export const PIO_GOAL = 3;
export const PIO_LIMIT = 180000; // a los 3 minutos se decide por pollitos, llave y puntos
export const PIO_PACE = 270; // ms entre paso y paso
export const PIO_FAST = 165; // con gusano o combo
export const PIO_STEPS = 20; // pasos al empezar
export const PIO_TRAIL = 6; // largo máximo del rastro
const WORM = 6; // gusano
const HATCH = 8; // cada pollito
const REST = 3200; // sin pasos: descansa este rato…
const REST_STEPS = 7; // …y recupera estos
const STUN = 1800; // rayo
const BUMP = 900; // choque

const rowOf = (i) => Math.floor(i / 7);
const AROUND = Array.from({ length: 56 }, (_, k) => [k - 1, k + 1, k - 7, k + 7].filter((j) => j >= 0 && j < 56 && Math.abs((k % 7) - (j % 7)) <= 1));
const isColor = (v) => Number.isInteger(v);
const isLoose = (v) => v === null || isColor(v) || v === "gold";

// Azar fijo por semilla y posición: no depende de quién se movió primero en otra parte del tablero
function pick(seed, x, y, n) {
  let h = Math.imul(seed ^ Math.imul(x + 1, 374761393), 668265263) ^ Math.imul(y + 1, 2147483647 - 1640531);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) % n;
}

/** ¿El jugador p puede ir a la casilla i? (a la del rival sí: es un choque) */
export function pioCan(S, p, i) {
  if (S.win != null || !AROUND[S.pos[p]].includes(i)) return false;
  if (i === S.pos[1 - p]) return true;
  const v = S.a[i];
  if (v === "k" + (1 - p) || v === "n" + (1 - p)) return false; // lo del rival no se toca
  if (v === "n" + p) return S.has[p];
  if (v === "wall") return S.picks[p] > 0;
  return true;
}

function path(a, from, to, avoid) {
  const seen = new Set([from]);
  const q = [from];
  for (const k of q) {
    if (k === to) return true;
    for (const j of AROUND[k]) {
      if (seen.has(j) || avoid.includes(j) || a[j] === "wall") continue;
      seen.add(j);
      q.push(j);
    }
  }
  return false;
}

/** Partida nueva. El tablero arranca en espejo: los dos tienen lo mismo a la misma distancia. */
export function pioStart(seed) {
  let c = 0;
  const rnd = (n) => pick(seed, 1000, c++, n);
  const mir = (i) => rowOf(i) * 7 + 6 - (i % 7);
  let a;
  for (let guard = 0; guard < 200; guard++) {
    a = Array(56).fill(null);
    const both = (i, v, w = v) => {
      a[i] = v;
      a[mir(i)] = w;
    };
    both(4 + 7 * rnd(2) + rnd(2), "k0", "k1");
    both(21 + 7 * rnd(2), "n0", "n1");
    a[24 + 7 * rnd(2)] = "bolt";
    const put = (v) => {
      for (let t = 0; t < 40; t++) {
        const i = rnd(8) * 7 + rnd(3);
        if (a[i] == null && a[mir(i)] == null && i !== 49 && i !== 42 && i !== 50) return both(i, v);
      }
    };
    put("steps");
    put("steps");
    put("pick");
    put("gold");
    for (let k = 0, n = 4 + rnd(2); k < n; k++) put("wall");
    for (let i = 0; i < 56; i++) {
      if (i === 49 || i === 55 || a[i] != null) continue;
      a[i] = rnd(4);
      if (a[mir(i)] == null && i % 7 !== 3) a[mir(i)] = a[i];
    }
    const nest = a.indexOf("n0");
    // Ninguna casilla puede quedar aislada: las llaves nuevas aparecen en cualquier lado
    const open = a.map((v, i) => (v !== "wall" && v !== "n0" && v !== "n1" ? i : -1)).filter((i) => i >= 0);
    if (AROUND[nest].some((j) => a[j] !== "wall") && open.every((i) => path(a, 49, i, [nest, mir(nest)]))) break;
  }
  return {
    seed, t: -3000, a, pos: [49, 55], has: [false, false], picks: [0, 0], pts: [0, 0], del: [0, 0], order: [],
    left: [PIO_STEPS, PIO_STEPS], trail: [[], []], rest: [null, null], free: [0, 0], boost: [0, 0], stun: [0, 0], safe: [0, 0], keys: [0, 0], cnt: [0, 0, 0, 0, 0, 0, 0],
    fallAt: null, lineAt: null, moved: [], ch: 0, own: 0, win: null, winT: null,
  };
}

function group(a, i) {
  const q = [[i, 0]];
  const seen = new Set([i]);
  for (const [k, d] of q)
    for (const j of AROUND[k])
      if (!seen.has(j) && ((isColor(a[j]) && (a[j] === a[k] || a[k] === "gold")) || (a[j] === "gold" && isColor(a[k])))) {
        q.push([j, d + 1]);
        seen.add(j);
      }
  return q;
}

function newKey(S, p) {
  const n = ++S.keys[p];
  for (let k = 0; k < 60; k++) {
    const side = pick(S.seed, 2000 + p, n * 100 + k, 3);
    const col = p === 0 ? 4 + side : 2 - side; // siempre del lado contrario a su nido
    const i = pick(S.seed, 3000 + p, n * 100 + k, k < 20 ? 3 : 8) * 7 + col;
    if (isLoose(S.a[i]) && !S.pos.includes(i)) {
      S.a[i] = "k" + p;
      return i;
    }
  }
  return -1;
}

// Se quedó sin pasos: a descansar
function tired(S, p, t, out) {
  if (S.left[p] > 0 || S.rest[p] != null || S.win != null) return;
  S.left[p] = 0;
  S.trail[p] = [];
  S.rest[p] = t + REST;
  S.free[p] = Math.max(S.free[p], t + REST);
  out?.push({ k: "tired", t, p });
}

// El rastro es más corto cuando quedan pocos pasos: nunca se roba más de lo que hay
const trim = (S, p) => {
  const max = Math.min(PIO_TRAIL, S.left[p]);
  if (S.trail[p].length > max) S.trail[p] = max ? S.trail[p].slice(-max) : [];
};

function walk(S, p, from, to, t, out) {
  const o = 1 - p;
  S.left[p]--;
  // Si vuelve a pisar su propio rastro, se corta ahí: así siempre es un camino seguido
  S.trail[p] = [...S.trail[p].slice(S.trail[p].lastIndexOf(from) + 1), from];
  S.trail[p] = S.trail[p].slice(S.trail[p].lastIndexOf(to) + 1);
  trim(S, p);
  const k = S.trail[o].indexOf(to);
  if (k >= 0) {
    const cells = S.trail[o].slice(0, k + 1);
    S.trail[o] = S.trail[o].slice(k + 1);
    S.left[o] -= cells.length;
    S.left[p] += cells.length;
    trim(S, o);
    out?.push({ k: "cut", t, p, to, cells, n: cells.length });
  }
}

function step(S, { p, to, t }, out) {
  if (t < S.free[p] || S.left[p] <= 0 || !Number.isInteger(to) || !pioCan(S, p, to)) return;
  const { a } = S;
  const o = 1 - p;
  if (to === S.pos[o]) {
    // Choque: el rival queda mareado y, si llevaba su llave, se le cae al lado
    if (S.safe[o] > t) return;
    S.stun[o] = Math.max(S.stun[o], t + BUMP);
    S.free[o] = Math.max(S.free[o], t + BUMP);
    S.safe[o] = t + 3500;
    S.free[p] = t + 450;
    let drop = -1;
    if (S.has[o]) {
      const around = AROUND[to].filter((j) => j !== S.pos[p] && isLoose(a[j]));
      if (around.length) {
        drop = around[pick(S.seed, 4000 + o, t, around.length)];
        a[drop] = "k" + o;
        S.has[o] = false;
      }
    }
    out?.push({ k: "bump", t, p, to, drop });
    if (drop >= 0 && S.fallAt == null) S.fallAt = t + 260;
    return;
  }
  const food = a[to];
  const from = S.pos[p];
  S.pos[p] = to;
  S.free[p] = t + (S.boost[p] > t ? PIO_FAST : PIO_PACE);
  S.own = p;
  walk(S, p, from, to, t, out);
  if (food === "n" + p) {
    S.has[p] = false;
    S.del[p]++;
    S.pts[p] += 10;
    S.left[p] += HATCH;
    S.order.push(p);
    if (S.del[p] >= PIO_GOAL) {
      S.win = p;
      S.winT = t;
    }
    const key = S.win == null ? newKey(S, p) : -1;
    out?.push({ k: "nest", t, p, from, to, key, n: S.del[p] });
    if (S.fallAt == null) S.fallAt = t + 170;
    tired(S, 1 - p, t, out);
    return;
  }
  let cells = [];
  let gain = 0;
  let hit = false;
  if (food != null) cells = [[to, 0]];
  if (food === "k" + p) {
    S.has[p] = true;
    gain = 5;
  } else if (food === "wall") {
    S.picks[p]--;
    gain = 2;
  } else if (food === "pick") {
    S.picks[p]++;
    gain = 1;
  } else if (food === "steps") {
    S.left[p] += WORM;
    S.boost[p] = Math.max(S.boost[p], t + 2500);
    S.free[p] = t + PIO_FAST;
    gain = 1;
  } else if (food === "bolt") {
    // El rayo rompe las 3 rocas más cercanas y marea al rival si está a 3 casillas o menos
    if (Math.max(Math.abs((S.pos[o] % 7) - (to % 7)), Math.abs(rowOf(S.pos[o]) - rowOf(to))) <= 3) {
      S.stun[o] = Math.max(S.stun[o], t + STUN);
      S.free[o] = Math.max(S.free[o], t + STUN);
      hit = true;
    }
    const dist = (j) => (rowOf(j) - rowOf(to)) ** 2 + ((j % 7) - (to % 7)) ** 2;
    const rocks = a.map((v, k) => (v === "wall" ? k : -1)).filter((k) => k >= 0).sort((x, y) => dist(x) - dist(y) || x - y).slice(0, 3);
    cells = [[to, 0], ...rocks.map((j, k) => [j, k + 1])];
    gain = cells.length;
  } else if (food != null) {
    cells = group(a, to);
    gain = cells.reduce((n, [j]) => n + (a[j] === "gold" ? 10 : 1), 0);
  }
  out?.push({ k: "eat", t, p, from, to, food, cells, vals: cells.map(([j]) => a[j]), gain, hit });
  for (const [j] of cells) a[j] = null;
  S.pts[p] += gain;
  if (S.fallAt == null) S.fallAt = t + 170;
  tired(S, 0, t, out);
  tired(S, 1, t, out);
}

function fall(S, t, out) {
  const { a, pos } = S;
  const moves = [];
  const solid = (i) => a[i] === "wall" || a[i] === "n0" || a[i] === "n1" || i === pos[0] || i === pos[1];
  const pace = Math.max(0.5, 1 - 0.13 * S.ch);
  let far = 0;
  const add = (from, to, n, grow) => {
    const lag = Math.round((to % 7) * 16 * pace);
    const dur = Math.round((240 + n * 55) * pace);
    moves.push([from, to, n, grow, lag, dur]);
    far = Math.max(far, lag + dur);
  };
  for (let c = 0; c < 7; c++) {
    let r = 7;
    while (r >= 0) {
      while (r >= 0 && solid(r * 7 + c)) r--;
      if (r < 0) break;
      let top = r;
      while (top > 0 && !solid((top - 1) * 7 + c)) top--;
      let w = r;
      for (let k = r; k >= top; k--) {
        const i = k * 7 + c;
        if (a[i] === null) continue;
        if (k !== w) {
          a[w * 7 + c] = a[i];
          a[i] = null;
          add(i, w * 7 + c, w - k, false);
        }
        w--;
      }
      const n = w - top + 1;
      for (let k = top; k <= w; k++) {
        const z = pick(S.seed, c, ++S.cnt[c], 1000);
        a[k * 7 + c] = z < 30 ? "gold" : z < 65 ? "steps" : z < 77 ? "bolt" : z < 87 ? "pick" : z % 4;
        add(-1, k * 7 + c, n, top > 0);
      }
      r = top - 1;
    }
  }
  S.fallAt = null;
  if (!moves.length) return;
  for (const m of moves) if (!S.moved.includes(m[1])) S.moved.push(m[1]);
  S.lineAt = Math.max(S.lineAt ?? 0, t + far + 15);
  out?.push({ k: "fall", t, moves });
}

// 3 o más iguales en línea donde participe algún bloque que acaba de caer
function lines(S) {
  const { a } = S;
  const out = new Set();
  for (const [across, n, rows] of [[true, 7, 8], [false, 8, 7]])
    for (let l = 0; l < rows; l++) {
      const at = (x) => (across ? l * 7 + x : x * 7 + l);
      for (let k = 0; k < n; ) {
        const v = a[at(k)];
        let e = k + 1;
        if (isColor(v)) {
          while (e < n && a[at(e)] === v) e++;
          if (e - k >= 3) {
            const run = Array.from({ length: e - k }, (_, x) => at(k + x));
            if (run.some((i) => S.moved.includes(i))) run.forEach((i) => out.add(i));
          }
        }
        k = e;
      }
    }
  return [...out].sort((x, y) => (x % 7) - (y % 7) || x - y);
}

function combo(S, t, out) {
  if (S.fallAt != null) {
    S.lineAt = S.fallAt + 1; // hay algo por caer: se mira después
    return;
  }
  S.lineAt = null;
  const cells = S.ch < 8 ? lines(S) : [];
  S.moved = [];
  if (!cells.length) {
    S.ch = 0;
    return;
  }
  S.ch++;
  const gain = 2 + S.ch;
  S.pts[S.own] += gain;
  if (S.ch === 2) {
    S.boost[S.own] = Math.max(S.boost[S.own], t + 2000); // combo x2: corre más rápido un rato y gana 3 pasos
    if (S.rest[S.own] == null) S.left[S.own] += 3;
  }
  out?.push({ k: "pop", t, p: S.own, cells, vals: cells.map((j) => S.a[j]), n: S.ch, gain });
  for (const j of cells) S.a[j] = null;
  S.fallAt = t + Math.max(120, 230 - S.ch * 20) + cells.length * 26;
}

export const pioSort = (x, y) => x.t - y.t || x.p - y.p;

/** Hace avanzar la partida hasta el momento T. inputs: movimientos ordenados con pioSort, posteriores a S.t. */
export function pioRun(S, inputs, T, out) {
  let i = 0;
  while (S.win == null) {
    const due = Math.min(S.fallAt ?? Infinity, S.lineAt ?? Infinity, S.rest[0] ?? Infinity, S.rest[1] ?? Infinity, PIO_LIMIT);
    const m = inputs[i];
    if (m && m.t < due && m.t <= T) {
      step(S, m, out);
      i++;
    } else if (due <= T) {
      if (due === PIO_LIMIT) {
        const v = (p) => S.del[p] * 1e6 + (S.has[p] ? 1e5 : 0) + S.pts[p];
        S.win = v(0) === v(1) ? S.seed % 2 : v(0) > v(1) ? 0 : 1;
        S.winT = due;
        out?.push({ k: "time", t: due, p: S.win });
      } else if (due === S.rest[0] || due === S.rest[1]) {
        const p = due === S.rest[0] ? 0 : 1;
        S.rest[p] = null;
        S.left[p] = REST_STEPS;
        out?.push({ k: "awake", t: due, p });
      } else if (due === S.fallAt) fall(S, due, out);
      else combo(S, due, out);
    } else break;
  }
  S.t = T;
  return S;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET  /api/duel/:id → cómo está la partida (el juego lo pregunta cada medio segundo)
// POST /api/duel/:id
//   { action: "pick", zone: 0..2 }          → el arquero elige dónde tirarse (en Piedra, Papel o Tiketito: la mano)
//   { action: "shot", x, y, c, b, v }       → el que patea manda su tiro; el servidor decide el resultado
//   { action: "step", moves, since }        → Pío Pop: movimientos [[número, casilla, momento], …]; devuelve los nuevos desde "since"
//   { action: "look", k, s, u, n }        → camiseta, pelota, número y nombre que eligió en el juego (solo estética)
//   { action: "cancel" }                    → salir de la partida (si ya empezó, pierde el que se va)
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { grantPack } from "@/lib/stickers.server";
import { advance, view, cleanShot, finalPoint, resolvePenalty, PICK_MS, PICK_GRACE_MS, SEEN_EVERY_MS, ABANDON_MS, NOSHOW_MS, bothIn } from "@/lib/duel";
import { PPT, pptPick, pptScore, pptFairWin } from "@/lib/duel-ppt";
import { PIO, pioMoves, pioScore, pioFairWin } from "@/lib/duel-pio";

const bad = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const first = (n) => String(n || "Jugador").trim().split(/\s+/)[0].slice(0, 14);

async function load(id, userId) {
  const m = await prisma.duelMatch.findUnique({ where: { id } });
  if (!m) return { error: bad("No encontramos la partida", 404) };
  const me = m.hostId === userId ? "h" : m.guestId === userId ? "g" : null;
  if (!me) return { error: bad("No sos parte de esta partida", 403) };
  return { m, me };
}

// Guarda un cambio solo si nadie lo cambió en el medio (si dos celus llegan a la vez, gana uno)
async function save(m, state, extra = {}) {
  const r = await prisma.duelMatch.updateMany({
    where: { id: m.id, version: m.version },
    data: { state, version: m.version + 1, ...extra },
  });
  return r.count ? { ...m, ...extra, state, version: m.version + 1 } : null;
}

// Cómo se nombra el juego en los avisos
const labels = (m) =>
  m.state?.kind === PPT
    ? { game: "Piedra, Papel o Tiketito", duel: "duelo" }
    : m.state?.kind === PIO
    ? { game: "Pío Pop", duel: "duelo" }
    : { game: "Pateador de Barrio", duel: "duelo de penales" };

async function names(m) {
  const us = await prisma.user.findMany({ where: { id: { in: [m.hostId, m.guestId].filter(Boolean) } }, select: { id: true, name: true } });
  const by = Object.fromEntries(us.map((u) => [u.id, first(u.name)]));
  return { h: by[m.hostId] || "Rival", g: by[m.guestId] || "Rival" };
}

// Avisa el resultado a los dos. Sin premio: los premios por duelos se definen más adelante
// (cada partida con premio se podría ganar a propósito con dos cuentas).
async function finish(m, winner, forfeit = false) {
  const winnerId = winner === "h" ? m.hostId : m.guestId;
  const loserId = winner === "h" ? m.guestId : m.hostId;
  if (!winnerId || !loserId) return;
  const nm = await names(m);
  const wName = winner === "h" ? nm.h : nm.g;
  const lName = winner === "h" ? nm.g : nm.h;
  const ppt = m.state?.kind === PPT;
  const pio = m.state?.kind === PIO;
  const sc = m.state?.rounds ? m.state.rounds : [];
  const goals = (side) => (ppt ? pptScore(sc)[side] : pio ? pioScore(sc)[side] : sc.filter((r) => r.s === side && r.res === "goal").length);
  const res = winner === "h" ? `${goals("h")} a ${goals("g")}` : `${goals("g")} a ${goals("h")}`;
  const { game, duel } = labels(m);
  try {
    await prisma.notification.createMany({
      data: forfeit
        ? [
            { userId: winnerId, type: "SYSTEM_ALERT", subtype: "DUEL_WON", title: "Ganaste el duelo por abandono", message: `${lName} dejó la partida de ${game}. Armá otra y pasale el código a quien quieras.` },
            { userId: loserId, type: "SYSTEM_ALERT", subtype: "DUEL_LOST", title: `Dejaste el ${duel}`, message: `Saliste de la partida y ganó ${wName}. ¡Pedile la revancha!` },
          ]
        : [
            { userId: winnerId, type: "SYSTEM_ALERT", subtype: "DUEL_WON", title: `¡Ganaste el ${duel}!`, message: `Le ganaste ${res} a ${lName} en ${game}.` },
            { userId: loserId, type: "SYSTEM_ALERT", subtype: "DUEL_LOST", title: `Perdiste el ${duel}`, message: `${wName} te ganó ${res} en ${game}. ¡Pedile la revancha!` },
          ],
    });
  } catch {}
  // Premio: un sobre de figuritas al ganador (no si ganó porque el otro se fue: eso se podría hacer a propósito)
  const played = pio ? pioFairWin(m.state, winner) : !ppt || pptFairWin(sc, winner);
  if (!forfeit && played) await grantPack(winnerId, "duel", `duel:${m.id}`, { reason: `Ganaste el duelo ${res}` }).catch(() => {});
}

// Uno de los dos nunca entró: se cancela sin ganador y se avisa a los dos
async function noShow(m, present) {
  const nm = await names(m);
  const absentId = present === "h" ? m.guestId : m.hostId;
  const presentId = present === "h" ? m.hostId : m.guestId;
  const absentName = present === "h" ? nm.g : nm.h;
  const presentName = present === "h" ? nm.h : nm.g;
  const { game, duel } = labels(m);
  try {
    await prisma.notification.createMany({
      data: [
        presentId && { userId: presentId, type: "SYSTEM_ALERT", subtype: "DUEL_CANCELLED", title: `Se canceló el ${duel}`, message: `${absentName} no entró a tiempo a ${game}. Armá otra partida cuando quieras.` },
        absentId && { userId: absentId, type: "SYSTEM_ALERT", subtype: "DUEL_CANCELLED", title: `Te perdiste el ${duel}`, message: `${presentName} te esperó pero no entraste a tiempo. ¡Desafialo de nuevo!` },
      ].filter(Boolean),
    });
  } catch {}
}

// Aplica los vencimientos pendientes y devuelve la partida al día
async function catchUp(m) {
  for (let i = 0; i < 3; i++) {
    const a = advance(m);
    if (!a) return m;
    const extra = a.done ? { status: "done", winnerId: a.winner === "h" ? m.hostId : m.guestId } : {};
    const saved = await save(m, a.state, extra);
    if (saved) {
      if (a.done) await finish(saved, a.winner);
      return saved;
    }
    m = await prisma.duelMatch.findUnique({ where: { id: m.id } }); // otro lo actualizó: releer
  }
  return m;
}

// Anota que este jugador sigue conectado y, si el rival dejó de dar señales hace rato, le da la partida
async function heartbeat(m, me) {
  // Anfitrión esperando en la pantalla del código: se anota que está mirando (para no avisarle de más)
  if (m.status === "waiting" && me === "h") {
    const now = Date.now();
    if (now - (m.state?.hostSeen || 0) < SEEN_EVERY_MS) return m;
    return (await save(m, { ...m.state, hostSeen: now })) || m;
  }
  if (m.status !== "playing" && m.status !== "done") return m;
  if (m.status === "done" && m.state?.rem?.id) return m;
  const now = Date.now();
  const other = me === "h" ? "g" : "h";
  const seen = { ...(m.state?.seen || {}) };
  // El rival nunca entró: pasado un rato se cancela sin ganador
  if (m.status === "playing" && !seen[other] && now - (m.state?.startAt || m.state?.phaseAt || now) > NOSHOW_MS) {
    const saved = await save(m, { ...m.state, seen: { ...seen, [me]: now }, phase: "done", left: "noshow" }, { status: "cancelled" });
    if (saved) await noShow(saved, me);
    return saved || (await prisma.duelMatch.findUnique({ where: { id: m.id } }));
  }
  if (m.status === "playing" && seen[other] && now - seen[other] > ABANDON_MS) {
    const saved = await save(m, { ...m.state, seen: { ...seen, [me]: now }, phase: "done", left: other }, { status: "done", winnerId: me === "h" ? m.hostId : m.guestId });
    if (saved) await finish(saved, me, true);
    return saved || (await prisma.duelMatch.findUnique({ where: { id: m.id } }));
  }
  if (seen[me] && now - seen[me] < SEEN_EVERY_MS) return m;
  seen[me] = now;
  let st = { ...m.state, seen };
  // Recién cuando están los dos arranca la cuenta de la tanda
  if (m.status === "playing" && st.phase === "ready" && bothIn(st) && !st.bothAt) st = { ...st, phaseAt: now, bothAt: now };
  return (await save(m, st)) || m; // si choca con otro cambio, se anota en la próxima
}

export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return bad("Iniciá sesión", 401);
  const { m: m0, me, error } = await load(String((await params)?.id || ""), userId);
  if (error) return error;
  let m = await catchUp(m0);
  m = await heartbeat(m, me);
  const since = Number(new URL(_req.url).searchParams.get("since")) || 0; // Pío Pop: solo los movimientos nuevos
  return NextResponse.json(view(m, me, await names(m), Date.now(), since), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return bad("Iniciá sesión", 401);
  const { m: m0, me, error } = await load(String((await params)?.id || ""), userId);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  if (body.action === "look") {
    // Lo que cada uno desbloqueó/eligió en su juego: camiseta (k), pelota (s) y nombre en la espalda (n)
    const int = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v)) || 0));
    const look = { k: int(body.k, 20), s: int(body.s, 20), u: int(body.u, 99) || 10, n: String(body.n || "").toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim().slice(0, 10) };
    let m = m0;
    for (let i = 0; i < 4; i++) {
      const saved = await save(m, { ...m.state, look: { ...(m.state?.look || {}), [me]: look } });
      if (saved) return NextResponse.json(view(saved, me, await names(saved)));
      m = await prisma.duelMatch.findUnique({ where: { id: m0.id } });
    }
    return bad("Probá de nuevo", 409);
  }

  if (body.action === "rematch") {
    // Revancha: cada uno la pide; cuando la pidieron los dos se arma una partida nueva con los mismos jugadores
    if (m0.status !== "done" || m0.state?.left || !m0.guestId) return bad("No se puede pedir revancha de esta partida", 409);
    let m = m0;
    for (let i = 0; i < 4; i++) {
      const rem = { h: false, g: false, id: null, ...(m.state?.rem || {}) };
      if (rem.id) break;
      rem[me] = true;
      if (rem.h && rem.g) {
        let created = null;
        for (let k = 0; k < 10 && !created; k++) {
          try {
            created = await prisma.duelMatch.create({
              data: { code: makeCode(), productId: m.productId, hostId: m.hostId, guestId: m.guestId, status: "playing", state: { ...(m.state?.kind ? { kind: m.state.kind } : {}), phase: "ready", phaseAt: Date.now(), round: 0, zone: null, rounds: [], look: m.state?.look || {} } },
              select: { id: true },
            });
          } catch (e) {
            if (e?.code !== "P2002") throw e;
          }
        }
        if (!created) return bad("No se pudo armar la revancha", 500);
        rem.id = created.id;
        const saved = await save(m, { ...m.state, rem });
        if (saved) { m = saved; break; }
        await prisma.duelMatch.delete({ where: { id: created.id } }).catch(() => {}); // el otro la armó a la vez
      } else {
        const saved = await save(m, { ...m.state, rem });
        if (saved) { m = saved; break; }
      }
      m = await prisma.duelMatch.findUnique({ where: { id: m0.id } });
    }
    return NextResponse.json(view(m, me, await names(m)));
  }

  if (body.action === "cancel") {
    if (m0.status === "waiting" || (m0.status === "playing" && !bothIn(m0.state))) {
      // Todavía no jugaban los dos: se cancela sin ganador
      await prisma.duelMatch.update({ where: { id: m0.id }, data: { status: "cancelled", state: { ...m0.state, phase: "done" } } });
    } else if (m0.status === "playing") {
      // Se fue en el medio: gana el otro
      const winner = me === "h" ? "g" : "h";
      let m = m0;
      for (let i = 0; i < 4 && m.status === "playing"; i++) {
        const saved = await save(m, { ...m.state, phase: "done", left: me }, { status: "done", winnerId: winner === "h" ? m.hostId : m.guestId });
        if (saved) { await finish(saved, winner, true); break; }
        m = await prisma.duelMatch.findUnique({ where: { id: m0.id } });
      }
    }
    return NextResponse.json({ ok: true });
  }

  // Si justo otro cambio (por ejemplo la señal de conexión del rival) se guardó a la vez, se reintenta
  let m = m0;
  for (let tries = 0; tries < 6; tries++) {
    if (tries) m = await prisma.duelMatch.findUnique({ where: { id: m0.id } });
    const r = await act(m, me, body);
    if (r !== RETRY) return r;
  }
  return bad("Probá de nuevo", 409);
}

const RETRY = Symbol("retry");
async function act(m0, me, body) {
  let m = await catchUp(m0);
  if (m.status !== "playing") return NextResponse.json(view(m, me, await names(m)));
  const st = m.state;

  if (st.kind === PPT) {
    if (body.action !== "pick") return bad("Acción desconocida");
    const next = pptPick(st, me, Number(body.zone));
    if (!next) return bad("Ahora no se puede elegir", 409);
    const saved = await save(m, next);
    if (!saved) return RETRY;
    return NextResponse.json(view(saved, me, await names(saved)));
  }

  if (st.kind === PIO) {
    if (body.action !== "step") return bad("Acción desconocida");
    const since = Number(body.since) || 0;
    const next = pioMoves(st, me, body.moves);
    const saved = next ? await save(m, next) : m;
    if (!saved) return RETRY;
    return NextResponse.json(view(saved, me, await names(saved), Date.now(), since));
  }

  const shooter = st.round % 2 === 0 ? "h" : "g";
  const now = Date.now();

  if (body.action === "pick") {
    const zone = Math.floor(Number(body.zone));
    if (st.phase !== "pick" || me === shooter || !(zone >= 0 && zone <= 2)) return bad("Ahora no se puede elegir", 409);
    // Eligió: pasa directo al tiro (no hace falta esperar los 3 segundos)
    const next = { ...st, zone, phase: "shoot", phaseAt: Math.min(now, st.phaseAt + PICK_MS + PICK_GRACE_MS) };
    const saved = await save(m, next);
    if (!saved) return RETRY;
    return NextResponse.json(view(saved, me, await names(saved)));
  }

  if (body.action === "shot") {
    if (st.phase !== "shoot" || me !== shooter) return bad("Todavía no pitó el árbitro", 409);
    const shot = cleanShot(body);
    const { fx, fy } = finalPoint(m.id, st.round, shot);
    const res = resolvePenalty(fx, fy, st.zone ?? 1, shot.c);
    const round = { s: shooter, zone: st.zone ?? 1, shot, fx, fy, res, noPick: !!st.noPick };
    const next = { ...st, rounds: [...st.rounds, round], phase: "show", phaseAt: now };
    const saved = await save(m, next);
    if (!saved) return RETRY;
    return NextResponse.json(view(saved, me, await names(saved)));
  }

  return bad("Acción desconocida");
}


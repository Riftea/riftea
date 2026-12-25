// Avisos de las salas entre celus (ver duel-room.js). El texto lo arma siempre Riftea: el juego solo dice qué pasó.
import prisma from "@/lib/prisma";
import { inviteMs } from "@/lib/duel";
import { cleanCode, roomAlive, roomPlayers, TURN_EVERY_MS, MAX_PLAYERS } from "@/lib/duel-room";

const first = (n) => String(n || "").trim().split(/\s+/)[0].slice(0, 14);

// Cambia el estado de la sala. fn devuelve el estado nuevo, o null si no hay nada que hacer.
// Si dos celus llegan a la vez, gana uno y el otro vuelve a mirar: así cada aviso sale una sola vez.
async function change(code, productId, fn) {
  for (let i = 0; i < 5; i++) {
    const m = await prisma.duelMatch.findUnique({ where: { code } });
    if (!roomAlive(m, productId)) return null;
    const state = fn(m);
    if (!state) return null;
    const r = await prisma.duelMatch.updateMany({ where: { id: m.id, version: m.version }, data: { state, version: m.version + 1 } });
    if (r.count) return { ...m, state };
  }
  return null;
}

async function info(m, ids) {
  const [p, us] = await Promise.all([
    prisma.product.findUnique({ where: { id: m.productId }, select: { title: true } }),
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
  ]);
  const by = Object.fromEntries(us.map((u) => [u.id, first(u.name)]));
  return { game: p?.title || "el juego", name: (id) => by[id] || "Tu amigo" };
}

const notify = (data) => (data.length ? prisma.notification.createMany({ data: data.map((d) => ({ type: "SYSTEM_ALERT", ...d })) }).catch(() => {}) : null);

/** Alguien abrió el link de la sala: se lo anota (si tiene cuenta) y se le avisa al anfitrión, una vez por persona. */
export async function enterRoom({ code, productId, userId }) {
  code = cleanCode(code);
  if (code.length !== 4) return false;
  const m = await change(code, productId, (m) => {
    if (m.hostId === userId || m.status !== "waiting") return null;
    if (Date.now() - new Date(m.createdAt).getTime() > inviteMs(m.state)) return null;
    const players = roomPlayers(m);
    if (!userId) return m.state.anon ? null : { ...m.state, anon: true };
    if (players.includes(userId) || players.length >= MAX_PLAYERS) return null;
    return { ...m.state, players: [...players, userId] };
  });
  if (!m) return false;
  const { game, name } = await info(m, userId ? [userId] : []);
  await notify([{ userId: m.hostId, subtype: "DUEL_JOINED", title: `¡${userId ? name(userId) : "Tu amigo"} entró a tu sala!`, message: `Te espera en ${game}.`, actionUrl: `/jugar/${m.productId}?duel=${m.code}` }]);
  return true;
}

/** El juego avisa: "turno" = el rival salió y lo están esperando; "fin" = terminó la partida número n. */
export async function roomNotice({ code, productId, userId, tipo, gano, n }) {
  code = cleanCode(code);
  n = Math.min(9999, Math.max(1, Math.floor(Number(n)) || 1));
  if (code.length !== 4 || !["turno", "fin"].includes(tipo)) return false;
  let host = false;
  const m = await change(code, productId, (m) => {
    host = !!userId && m.hostId === userId;
    // Solo quien está en la sala: el anfitrión, un invitado con cuenta o el invitado sin cuenta
    if (!host && !(userId ? roomPlayers(m).includes(userId) : m.state.anon)) return null;
    if (tipo === "fin") return n > (m.state.fin || 0) ? { ...m.state, fin: n } : null;
    const k = host ? "g" : "h";
    const at = m.state.turnAt || {};
    return Date.now() - (at[k] || 0) >= TURN_EVERY_MS ? { ...m.state, turnAt: { ...at, [k]: Date.now() } } : null;
  });
  if (!m) return false;
  const guests = roomPlayers(m);
  const { game, name } = await info(m, [m.hostId, ...guests]);
  const actionUrl = `/jugar/${m.productId}?duel=${m.code}`;
  const me = userId ? name(userId) : "Tu amigo";
  if (tipo === "turno") {
    await notify((host ? guests : [m.hostId]).map((id) => ({ userId: id, subtype: "DUEL_TURN", title: `${me} te está esperando`, message: `Tu partida de ${game} sigue en pie. ¡Volvé a jugar!`, actionUrl })));
    return true;
  }
  // Resultado: de a dos se avisa a los dos; si son más, solo se sabe cómo le fue a quien avisa
  const others = host ? guests : [m.hostId];
  const result = (id, won, rival) => ({ userId: id, subtype: won ? "DUEL_WON" : "DUEL_LOST", title: won ? "¡Ganaste la partida!" : "Perdiste la partida", message: won ? `Le ganaste a ${rival === "Tu amigo" ? "tu amigo" : rival} en ${game}.` : `${rival} te ganó en ${game}. ¡Pedile la revancha!`, actionUrl: `/jugar/${m.productId}` });
  const list = [];
  if (guests.length <= 1) {
    if (userId) list.push(result(userId, !!gano, others[0] ? name(others[0]) : "tu amigo"));
    if (others[0]) list.push(result(others[0], !gano, me));
  }
  await notify(list);
  return true;
}

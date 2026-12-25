export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST /api/duel
//   { action: "create", productId, game? } → crea una partida (solo quien tiene el juego) y devuelve el código
//                                     game: "ppt" = Piedra, Papel o Tiketito; "pio" = Pío Pop; sin game = penales
//                                     guests: true = los invitados entran con el link sin tener cuenta (2 horas)
//   { action: "join", code }        → un amigo con cuenta en Riftea se une con el código (o el anfitrión vuelve)
//   { action: "enter", code, productId } → se abrió el link de una sala entre celus: se anota y se avisa al anfitrión
//   { action: "aviso", code, productId, tipo, gano, n } → el juego avisa "turno" (te esperan) o "fin" (resultado)
//                                     (estas dos también andan para el invitado sin cuenta de una sala abierta)
//   { action: "mine", productId }   → la partida en curso de este jugador, para volver a entrar
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { newState, WAIT_MS, inviteMs, HOST_AWAY_MS } from "@/lib/duel";
import { enterRoom, roomNotice } from "@/lib/duel-room.server";
import { PPT } from "@/lib/duel-ppt";
import { PIO } from "@/lib/duel-pio";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I para no confundir
const makeCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const bad = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });

async function ownsGame(userId, role, productId) {
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, type: true, sellerId: true } });
  if (!product || String(product.type || "").toUpperCase() !== "GAME") return false;
  if (product.sellerId === userId || role === "ADMIN" || role === "SUPERADMIN") return true;
  const bought = await prisma.purchaseItem.findFirst({
    where: { productId, purchase: { userId, status: { in: ACCESS_STATUSES } } },
    select: { id: true },
  });
  return !!bought;
}

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const body = (await req.json().catch(() => null)) || {};
  if (body.action === "enter" || body.action === "aviso") {
    const data = { code: body.code, productId: String(body.productId || ""), userId: userId || null };
    const sent = body.action === "enter" ? await enterRoom(data) : await roomNotice({ ...data, tipo: body.tipo, gano: body.gano === true, n: body.n });
    return NextResponse.json({ ok: true, sent });
  }
  if (!userId) return bad("Iniciá sesión en Riftea para jugar online", 401);
  const role = String(session.user.role || "").toUpperCase();
  const now = Date.now();

  if (body.action === "create") {
    const productId = String(body.productId || "");
    if (!(await ownsGame(userId, role, productId))) return bad("Para crear una partida tenés que tener el juego", 403);
    // Una sola invitación abierta por persona: la anterior se cancela
    await prisma.duelMatch.updateMany({ where: { hostId: userId, status: "waiting" }, data: { status: "cancelled" } });
    for (let i = 0; i < 10; i++) {
      try {
        const m = await prisma.duelMatch.create({
          data: { code: makeCode(), productId, hostId: userId, status: "waiting", state: { ...newState([PPT, PIO].includes(body.game) ? body.game : null), ...(body.guests === true ? { open: true } : {}) } },
          select: { id: true, code: true },
        });
        return NextResponse.json({ ok: true, id: m.id, code: m.code, guests: body.guests === true });
      } catch (e) {
        if (e?.code !== "P2002") throw e; // código repetido: probar otro
      }
    }
    return bad("No se pudo crear la partida, probá de nuevo", 500);
  }

  if (body.action === "join") {
    const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    if (code.length !== 4) return bad("El código tiene 4 letras y números");
    let m = await prisma.duelMatch.findUnique({ where: { code } });
    if (!m || m.status === "cancelled") return bad("No encontramos esa partida", 404);
    if (m.hostId === userId) {
      if (m.status === "playing") return NextResponse.json({ ok: true, id: m.id }); // el anfitrión vuelve a su partida
      if (m.status === "waiting") return bad("Ese código es tuyo: pasáselo a tu amigo");
      return bad("Esa partida ya terminó");
    }
    if (m.guestId === userId && m.status !== "waiting") return NextResponse.json({ ok: true, id: m.id }); // volvió a entrar
    if (m.status !== "waiting") return bad("Esa partida ya empezó o terminó");
    if (now - new Date(m.createdAt).getTime() > inviteMs(m.state)) {
      await prisma.duelMatch.update({ where: { id: m.id }, data: { status: "cancelled" } });
      return bad("Ese código ya venció, pedile uno nuevo");
    }
    // Mientras el anfitrión espera, su señal de conexión cambia la partida cada 2 segundos. Si justo se cruzan,
    // se vuelve a intentar: "alguien se unió antes" es solo cuando de verdad entró otra persona.
    const kind = m.state?.kind || null;
    let hostHere = false;
    let joined = false;
    for (let i = 0; i < 6 && !joined; i++) {
      if (i) m = await prisma.duelMatch.findUnique({ where: { id: m.id } });
      if (m?.guestId === userId) return NextResponse.json({ ok: true, id: m.id });
      if (m?.status !== "waiting") return bad("Alguien se unió antes que vos", 409);
      // Si el anfitrión está mirando la pantalla del código, ya cuenta como presente
      hostHere = now - (m.state?.hostSeen || 0) < HOST_AWAY_MS;
      const st = { ...(kind ? { kind } : {}), phase: "ready", phaseAt: now, startAt: now, round: 0, zone: null, rounds: [], look: m.state?.look || {}, seen: hostHere ? { h: m.state.hostSeen } : {} };
      const r = await prisma.duelMatch.updateMany({
        where: { id: m.id, status: "waiting", version: m.version },
        data: { guestId: userId, status: "playing", state: st, version: m.version + 1 },
      });
      joined = r.count > 0;
    }
    if (!joined) return bad("No se pudo entrar, probá de nuevo", 409);
    if (!hostHere) {
      // El anfitrión no está en el juego: se le avisa (también al celu) con el link para volver directo
      const guest = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }).catch(() => null);
      const gName = String(guest?.name || "Tu amigo").trim().split(/\s+/)[0].slice(0, 14);
      await prisma.notification
        .create({ data: { userId: m.hostId, type: "SYSTEM_ALERT", subtype: "DUEL_JOINED", title: kind ? `¡${gName} aceptó tu duelo!` : `¡${gName} aceptó tu duelo de penales!`, message: kind ? `Entrá ya a ${kind === PIO ? "Pío Pop" : "Piedra, Papel o Tiketito"}: arranca cuando estén los dos.` : "Entrá ya a Pateador de Barrio: la tanda arranca cuando estén los dos.", actionUrl: `/jugar/${m.productId}?duel=${m.code}` } })
        .catch(() => {});
    }
    return NextResponse.json({ ok: true, id: m.id });
  }

  if (body.action === "mine") {
    // Al abrir el juego: ¿tengo una partida en curso (o una invitación abierta) para volver?
    const productId = String(body.productId || "");
    const recent = new Date(now - 30 * 60 * 1000);
    const m = await prisma.duelMatch.findFirst({
      where: { productId, status: "playing", updatedAt: { gte: recent }, OR: [{ hostId: userId }, { guestId: userId }] },
      orderBy: { updatedAt: "desc" },
      select: { id: true, code: true, status: true },
    });
    if (m) return NextResponse.json({ ok: true, ...m });
    const w = await prisma.duelMatch.findFirst({
      where: { productId, status: "waiting", hostId: userId, createdAt: { gte: new Date(now - WAIT_MS) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, code: true, status: true },
    });
    return NextResponse.json({ ok: true, id: w?.id || null, code: w?.code || null, status: w?.status || null });
  }

  return bad("Acción desconocida");
}

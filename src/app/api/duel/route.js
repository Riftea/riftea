export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST /api/duel
//   { action: "create", productId } → crea una partida (solo quien tiene el juego) y devuelve el código
//   { action: "join", code }        → un amigo con cuenta en Riftea se une con el código
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { newState, WAIT_MS } from "@/lib/duel";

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
  if (!userId) return bad("Iniciá sesión en Riftea para jugar online", 401);
  const role = String(session.user.role || "").toUpperCase();
  const body = await req.json().catch(() => ({}));
  const now = Date.now();

  if (body.action === "create") {
    const productId = String(body.productId || "");
    if (!(await ownsGame(userId, role, productId))) return bad("Para crear una partida tenés que tener el juego", 403);
    // Una sola invitación abierta por persona: la anterior se cancela
    await prisma.duelMatch.updateMany({ where: { hostId: userId, status: "waiting" }, data: { status: "cancelled" } });
    for (let i = 0; i < 10; i++) {
      try {
        const m = await prisma.duelMatch.create({
          data: { code: makeCode(), productId, hostId: userId, status: "waiting", state: newState() },
          select: { id: true, code: true },
        });
        return NextResponse.json({ ok: true, id: m.id, code: m.code });
      } catch (e) {
        if (e?.code !== "P2002") throw e; // código repetido: probar otro
      }
    }
    return bad("No se pudo crear la partida, probá de nuevo", 500);
  }

  if (body.action === "join") {
    const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    if (code.length !== 4) return bad("El código tiene 4 letras y números");
    const m = await prisma.duelMatch.findUnique({ where: { code } });
    if (!m || m.status === "cancelled") return bad("No encontramos esa partida", 404);
    if (m.hostId === userId) return bad("Ese código es tuyo: pasáselo a tu amigo");
    if (m.guestId === userId && m.status !== "waiting") return NextResponse.json({ ok: true, id: m.id }); // volvió a entrar
    if (m.status !== "waiting") return bad("Esa partida ya empezó o terminó");
    if (now - new Date(m.createdAt).getTime() > WAIT_MS) {
      await prisma.duelMatch.update({ where: { id: m.id }, data: { status: "cancelled" } });
      return bad("Ese código ya venció, pedile uno nuevo");
    }
    const st = { phase: "ready", phaseAt: now, round: 0, zone: null, rounds: [], look: m.state?.look || {} };
    const r = await prisma.duelMatch.updateMany({
      where: { id: m.id, status: "waiting", version: m.version },
      data: { guestId: userId, status: "playing", state: st, version: m.version + 1 },
    });
    if (!r.count) return bad("Alguien se unió antes que vos", 409);
    return NextResponse.json({ ok: true, id: m.id });
  }

  return bad("Acción desconocida");
}

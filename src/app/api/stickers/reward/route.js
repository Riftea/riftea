export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST { productId } → el juego avisa que la persona ganó (pasó un nivel, terminó una partida).
// Como el juego corre en el celu y se puede trucar, da como mucho 1 sobre por juego por día
// (y 3 por día en total). Solo si la persona tiene el juego, o si entró con su cuenta a la sala de alguien
// que lo tiene ({ code }): así también gana su sobre el amigo invitado.
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { hasProductAccess } from "@/lib/reviews.server";
import { cleanCode, isRoomPlayer } from "@/lib/duel-room";
import { grantPack, arDay } from "@/lib/stickers.server";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ ok: false, reason: "login", error: "Iniciá sesión" }, { status: 401 });
  const { productId, code } = (await req.json().catch(() => null)) || {};
  const p = await prisma.product.findUnique({ where: { id: String(productId || "") }, select: { id: true, title: true, type: true, sellerId: true } });
  if (!p || p.type !== "GAME") return Response.json({ ok: false, error: "Juego no encontrado" }, { status: 404 });
  let ok = p.sellerId === userId || (await hasProductAccess(userId, p.id));
  if (!ok && cleanCode(code).length === 4) {
    const room = await prisma.duelMatch.findUnique({ where: { code: cleanCode(code) }, select: { productId: true, createdAt: true, state: true } });
    ok = isRoomPlayer(room, p.id, userId);
  }
  if (!ok) return Response.json({ ok: false, reason: "nogame", error: "No tenés este juego" }, { status: 403 });
  const r = await grantPack(userId, "game", `game:${p.id}:${arDay()}`, { reason: `Por jugar ${p.title}` });
  return Response.json({ ok: true, granted: r.granted, reason: r.limit ? "limit" : r.already ? "today" : null });
}

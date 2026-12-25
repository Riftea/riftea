export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST { stickerIds: [...] } → pega en mi álbum las figuritas que tengo
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { cleanPlace, getPasted, savePasted } from "@/lib/album-paste.server";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });
  const albumId = String((await params)?.id || "");
  const body = await req.json().catch(() => ({}));
  // { placements: [{ id, x, y, r }] } (o el viejo { stickerIds: [...] })
  const list = Array.isArray(body.placements) ? body.placements : (Array.isArray(body.stickerIds) ? body.stickerIds : []).map((id) => ({ id }));
  const places = Object.fromEntries(list.slice(0, 200).map((p) => [String(p.id), p.x === undefined ? null : cleanPlace(p)]));
  const wanted = Object.keys(places);
  if (!wanted.length) return Response.json({ ok: false, error: "Nada para pegar" }, { status: 400 });
  const owned = await prisma.userSticker.findMany({
    where: { userId, stickerId: { in: wanted }, count: { gt: 0 }, sticker: { albumId } },
    select: { stickerId: true },
  });
  const ok = owned.map((o) => o.stickerId);
  const pasted = await getPasted(userId, albumId);
  for (const id of ok) if (!(id in pasted)) pasted[id] = places[id];
  await savePasted(userId, albumId, pasted);
  return Response.json({ ok: true, pasted: ok });
}

// DELETE { stickerId } → arrancar una figurita mal pegada: se rompe y se pierde (si tenés repetida, la podés volver a pegar)
export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });
  const albumId = String((await params)?.id || "");
  const body = await req.json().catch(() => ({}));
  const stickerId = String(body.stickerId || "");
  const pasted = await getPasted(userId, albumId);
  if (!(stickerId in pasted)) return Response.json({ ok: false, error: "Esa figurita no está pegada" }, { status: 400 });
  const left = await prisma.$transaction(async (tx) => {
    const row = await tx.userSticker.findUnique({ where: { userId_stickerId: { userId, stickerId } } });
    if (!row) return 0;
    if (row.count <= 1) {
      await tx.userSticker.delete({ where: { userId_stickerId: { userId, stickerId } } });
      return 0;
    }
    const u = await tx.userSticker.update({ where: { userId_stickerId: { userId, stickerId } }, data: { count: { decrement: 1 } } });
    return u.count;
  });
  delete pasted[stickerId];
  await savePasted(userId, albumId, pasted);
  return Response.json({ ok: true, left });
}

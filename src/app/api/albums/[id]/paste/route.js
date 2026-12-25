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

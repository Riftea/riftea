export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST { stickerIds: [...] } → pega en mi álbum las figuritas que tengo
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { getPasted, savePasted } from "@/lib/album-paste.server";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });
  const albumId = String((await params)?.id || "");
  const body = await req.json().catch(() => ({}));
  const wanted = (Array.isArray(body.stickerIds) ? body.stickerIds : []).map(String).slice(0, 200);
  if (!wanted.length) return Response.json({ ok: false, error: "Nada para pegar" }, { status: 400 });
  const owned = await prisma.userSticker.findMany({
    where: { userId, stickerId: { in: wanted }, count: { gt: 0 }, sticker: { albumId } },
    select: { stickerId: true },
  });
  const ok = owned.map((o) => o.stickerId);
  const pasted = await getPasted(userId, albumId);
  await savePasted(userId, albumId, [...pasted, ...ok]);
  return Response.json({ ok: true, pasted: ok });
}

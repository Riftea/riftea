export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET → los álbumes que subí como artista (con su estado) · ?all=1 para el superadmin: todos los pendientes
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { publicName, PUBLIC_USER_SELECT } from "@/lib/public-user";

export async function GET(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ ok: false }, { status: 401 });
  const isSuper = String(session.user.role || "").toUpperCase() === "SUPERADMIN";
  const all = isSuper && new URL(req.url).searchParams.get("all") === "1";
  const rows = await prisma.stickerAlbum.findMany({
    where: all ? {} : { artistId: userId },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
    select: { id: true, title: true, status: true, reviewNote: true, coverUrl: true, artistId: true, createdAt: true, _count: { select: { stickers: true } } },
  });
  const artists = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((a) => a.artistId))] } }, select: PUBLIC_USER_SELECT });
  const byId = Object.fromEntries(artists.map((u) => [u.id, publicName(u)]));
  return Response.json({ ok: true, items: rows.map((r) => ({ ...r, artist: byId[r.artistId] || "Artista", size: r._count.stickers })) });
}

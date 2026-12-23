export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET  → álbumes aprobados (+ mi progreso si hay sesión)
// POST → un artista manda su álbum para revisión { title, description, coverUrl, stickers: [{ title, imageUrl, thumbUrl, rarity }] }
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { cleanAlbumInput, progressFor } from "@/lib/stickers.server";
import { publicName, PUBLIC_USER_SELECT } from "@/lib/public-user";

export async function GET() {
  const session = await getServerSession(authOptions);
  const albums = await prisma.stickerAlbum.findMany({
    where: { status: "APPROVED" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, title: true, description: true, coverUrl: true, artistId: true },
  });
  const artists = await prisma.user.findMany({ where: { id: { in: [...new Set(albums.map((a) => a.artistId))] } }, select: PUBLIC_USER_SELECT });
  const byId = Object.fromEntries(artists.map((u) => [u.id, publicName(u)]));
  const prog = await progressFor(session?.user?.id, albums.map((a) => a.id));
  return Response.json({
    ok: true,
    items: albums.map((a) => ({ ...a, artist: byId[a.artistId] || "Artista", progress: prog[a.id] || { have: 0, total: 0 } })),
  });
}

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });
  const pendingMine = await prisma.stickerAlbum.count({ where: { artistId: userId, status: "PENDING" } });
  if (pendingMine >= 3) return Response.json({ ok: false, error: "Ya tenés 3 álbumes esperando revisión." }, { status: 429 });
  const c = cleanAlbumInput(await req.json().catch(() => ({})));
  if (c.error) return Response.json({ ok: false, error: c.error }, { status: 400 });
  const album = await prisma.stickerAlbum.create({
    data: { artistId: userId, title: c.title, description: c.description, coverUrl: c.coverUrl, stickers: { create: c.stickers } },
    select: { id: true },
  });
  // Aviso a los superadmins
  const supers = await prisma.user.findMany({ where: { role: "SUPERADMIN" }, select: { id: true } });
  await prisma.notification
    .createMany({
      data: supers.map((s) => ({
        userId: s.id,
        type: "SYSTEM_ALERT",
        title: "📒 Álbum nuevo para revisar",
        message: `"${c.title}" (${c.stickers.length} figuritas) espera tu aprobación.`,
        actionUrl: "/admin/albumes",
      })),
    })
    .catch(() => {});
  return Response.json({ ok: true, id: album.id });
}

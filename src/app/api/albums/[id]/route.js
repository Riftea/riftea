export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET   → el álbum con sus figuritas y cuántas tengo de cada una
// PATCH → superadmin: { status: "APPROVED" | "REJECTED", note }
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { publicName, PUBLIC_USER_SELECT } from "@/lib/public-user";
import { getPasted } from "@/lib/album-paste.server";

export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const id = String((await params)?.id || "");
  const a = await prisma.stickerAlbum.findUnique({
    where: { id },
    select: {
      id: true, title: true, description: true, coverUrl: true, status: true, reviewNote: true, artistId: true,
      stickers: { orderBy: { number: "asc" }, select: { id: true, number: true, title: true, imageUrl: true, thumbUrl: true, rarity: true } },
    },
  });
  if (!a || (a.status !== "APPROVED" && a.artistId !== userId && !isSuper)) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  const artist = await prisma.user.findUnique({ where: { id: a.artistId }, select: PUBLIC_USER_SELECT });
  const mine = userId
    ? await prisma.userSticker.findMany({ where: { userId, stickerId: { in: a.stickers.map((s) => s.id) } }, select: { stickerId: true, count: true } })
    : [];
  const count = Object.fromEntries(mine.map((m) => [m.stickerId, m.count]));
  // Las que no tenés se mandan sin imagen (así no se ven antes de conseguirlas), salvo al artista o al superadmin
  const reveal = a.artistId === userId || isSuper;
  const pastedMap = await getPasted(userId, a.id);
  const stickers = a.stickers.map((s) => {
    const base = count[s.id] || reveal ? { ...s, count: count[s.id] || 0 } : { id: s.id, number: s.number, rarity: s.rarity, count: 0 };
    const pasted = !!count[s.id] && s.id in pastedMap;
    return { ...base, pasted, place: pasted ? pastedMap[s.id] : null };
  });
  return Response.json({
    ok: true,
    album: { ...a, stickers, artist: artist ? publicName(artist) : "Artista", artistProfile: `/tienda/${a.artistId}` },
    progress: { have: mine.length, total: a.stickers.length },
    canReview: isSuper,
    canPreview: reveal,
  });
}

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return Response.json({ ok: false }, { status: 403 });
  const id = String((await params)?.id || "");
  const body = await req.json().catch(() => ({}));
  if (!["APPROVED", "REJECTED"].includes(body.status)) return Response.json({ ok: false, error: "Estado inválido" }, { status: 400 });
  const note = String(body.note || "").trim().slice(0, 300) || null;
  const a = await prisma.stickerAlbum.update({ where: { id }, data: { status: body.status, reviewNote: note }, select: { title: true, artistId: true } });
  await prisma.notification
    .create({
      data: {
        userId: a.artistId,
        type: "SYSTEM_ALERT",
        title: body.status === "APPROVED" ? "✅ Tu álbum ya está publicado" : "Tu álbum no fue aprobado",
        message: body.status === "APPROVED" ? `"${a.title}" ya se puede llenar con los sobres de los juegos.` : `"${a.title}"${note ? `: ${note}` : ". Revisalo y mandalo de nuevo."}`,
        actionUrl: `/albumes/${id}`,
      },
    })
    .catch(() => {});
  return Response.json({ ok: true });
}

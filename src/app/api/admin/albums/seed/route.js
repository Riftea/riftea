// Superadmin: crea (ya aprobado) un álbum de los que arma Riftea. Si ya existe con ese nombre, no hace nada.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { seedAlbumPayload } from "@/lib/seed-albums";
import { cleanAlbumInput } from "@/lib/stickers.server";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return NextResponse.json({ ok: false, error: "Solo el superadmin" }, { status: 403 });
  const { slug } = await req.json().catch(() => ({}));
  const payload = seedAlbumPayload(String(slug || ""));
  if (!payload) return NextResponse.json({ ok: false, error: "Álbum desconocido" }, { status: 400 });
  const exists = await prisma.stickerAlbum.findFirst({ where: { title: payload.title }, select: { id: true } });
  if (exists) return NextResponse.json({ ok: true, id: exists.id, already: true });
  const clean = cleanAlbumInput(payload);
  if (clean.error) return NextResponse.json({ ok: false, error: clean.error }, { status: 400 });
  const album = await prisma.stickerAlbum.create({
    data: {
      artistId: session.user.id,
      title: clean.title,
      description: clean.description,
      coverUrl: clean.coverUrl,
      status: "APPROVED",
      stickers: { create: clean.stickers },
    },
    select: { id: true },
  });
  return NextResponse.json({ ok: true, id: album.id });
}

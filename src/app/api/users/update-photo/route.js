// src/app/api/users/update-photo/route.js
// Guarda como foto de perfil una imagen ya subida (y procesada con sharp) por /api/uploads.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

// Solo se aceptan imágenes generadas por /api/uploads: disco local o Vercel Blob.
const LOCAL_RE = /^\/uploads\/[0-9a-f]{32}(_thumb)?\.webp$/;
const BLOB_RE = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/uploads\/[0-9a-f]{32}\/[0-9a-f]{32}(_thumb)?(-[A-Za-z0-9]+)?\.webp$/;

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return Response.json({ error: "Iniciá sesión para cambiar la foto." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const url = String(body?.url || "").trim();
    if (!LOCAL_RE.test(url) && !BLOB_RE.test(url)) {
      return Response.json({ error: "Imagen no válida. Volvé a subirla." }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: session.user.id },
      data: { image: url },
      select: { id: true, image: true },
    });

    return Response.json({ success: true, imageUrl: user.image });
  } catch (error) {
    console.error("[update-photo]", error);
    return Response.json({ error: "No se pudo guardar la foto." }, { status: 500 });
  }
}

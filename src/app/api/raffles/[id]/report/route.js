// POST { category, message } → denunciar un sorteo (requiere sesión)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { createReport } from "@/services/report.service";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ ok: false, error: "Iniciá sesión para denunciar." }, { status: 401 });
  }
  const { id } = await params;
  const raffle = await prisma.raffle.findUnique({ where: { id }, select: { id: true } });
  if (!raffle) return Response.json({ ok: false, error: "Sorteo no encontrado" }, { status: 404 });

  // Máximo 3 denuncias por persona y sorteo por día (evita spam)
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const recent = await prisma.report.count({
    where: { raffleId: id, userId: session.user.id, createdAt: { gte: since } },
  });
  if (recent >= 3) {
    return Response.json({ ok: false, error: "Ya enviaste denuncias de este sorteo hoy. Las estamos revisando." }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  try {
    await createReport({
      kind: "RAFFLE",
      category: body?.category,
      message: body?.message,
      raffleId: id,
      userId: session.user.id,
      contactEmail: session.user.email,
    });
    return Response.json({ ok: true });
  } catch (e) {
    if (e?.message === "MESSAGE_TOO_SHORT") {
      return Response.json({ ok: false, error: "Contanos en pocas palabras qué pasó." }, { status: 400 });
    }
    console.error("POST report error:", e);
    return Response.json({ ok: false, error: "No se pudo enviar la denuncia." }, { status: 500 });
  }
}

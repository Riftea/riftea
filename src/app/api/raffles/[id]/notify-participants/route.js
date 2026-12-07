export const runtime = 'nodejs';
// src/app/api/raffles/[id]/notify-participants/route.js
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { notifyRaffleParticipants, fmtTimeAR } from "@/services/notify.service";

async function getParams(ctx) {
  const p = (ctx && (await ctx.params)) || {};
  return p || {};
}

export async function POST(req, ctx) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const { id: raffleId } = await getParams(ctx);
    if (!raffleId) {
      return Response.json({ error: "MISSING_RAFFLE_ID" }, { status: 400 });
    }

    // Verificar que el usuario sea el owner del sorteo
    const raffle = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: {
        id: true,
        title: true,
        ownerId: true,
        status: true,
        drawAt: true,
        maxParticipants: true,
        _count: { select: { participations: true } }
      }
    });

    if (!raffle) {
      return Response.json({ error: "RAFFLE_NOT_FOUND" }, { status: 404 });
    }

    if (raffle.ownerId !== session.user.id) {
      return Response.json({ error: "NOT_OWNER" }, { status: 403 });
    }

    const drawTime = raffle.drawAt ? fmtTimeAR(raffle.drawAt) : "próximamente";
    const sent = await notifyRaffleParticipants(prisma, raffleId, {
      subtype: "RAFFLE_READY_TO_DRAW",
      title: "🎯 ¡Sorteo listo para ejecutar!",
      message: `El sorteo "${raffle.title}" alcanzó su capacidad máxima. Se ejecuta el ${drawTime}. ¡Mucha suerte!`,
      actionUrl: `/sorteo/${raffleId}/en-vivo`,
    });

    return Response.json({
      ok: true,
      notificationsSent: sent,
      participants: raffle._count.participations
    });

  } catch (error) {
    console.error("Error enviando notificaciones:", error);
    return Response.json(
      { error: "INTERNAL_ERROR", details: error.message },
      { status: 500 }
    );
  }
}
// Datos públicos de un sorteo para la "tarjeta" que muestran WhatsApp, Facebook, X, etc.
// Solo sorteos aprobados (listados o no listados: el link lo comparte el organizador).
// Nunca devuelve datos de borradores, pendientes ni rechazados.
import prisma from "@/lib/prisma";

const SHOWN = ["ACTIVE", "PUBLISHED", "READY_TO_DRAW", "FINISHED", "COMPLETED"];

export async function getRaffleShareData(id) {
  if (!id || typeof id !== "string" || id.length > 64) return null;
  try {
    const r = await prisma.raffle.findUnique({
      where: { id },
      select: {
        title: true,
        imageUrl: true,
        prizeValue: true,
        maxParticipants: true,
        status: true,
        listingStatus: true,
        _count: { select: { participations: true } },
      },
    });
    if (!r || r.listingStatus !== "APPROVED" || !SHOWN.includes(String(r.status))) return null;
    const max = Number(r.maxParticipants) || 0;
    const applied = r._count?.participations ?? 0;
    return {
      title: r.title || "Sorteo",
      imageUrl: r.imageUrl || null,
      prizeValue: Number(r.prizeValue) || 0,
      max,
      applied,
      left: Math.max(0, max - applied),
      finished: ["FINISHED", "COMPLETED"].includes(String(r.status)),
    };
  } catch {
    return null;
  }
}

export const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

// src/services/loop.service.js
// Sorteo en loop: cuando una vuelta sale sorteada, se abre la siguiente igual
// (mismo premio, mismo cupo) hasta completar loopTotal vueltas (máximo 10).
//
// - Cada vuelta es un sorteo independiente: su propio ganador, palabra clave y cobro.
// - No se duplica: la base tiene un índice único (loopParentId, loopIndex).
// - Si una vuelta vence sin llenarse, la serie termina ahí (no se abre la siguiente).
// - Se avisa al organizador y a los participantes de la vuelta anterior.

import prisma from "@/lib/prisma";
import { notifyRaffleParticipants } from "@/services/notify.service";

const COPY_FIELDS = [
  "title", "description", "imageUrl", "prizeTitle", "prizeDescription", "prizeValue",
  "prizeImage", "prizeCategory", "youtubeUrl", "images", "ownerId", "ownerImage",
  "maxParticipants", "isPrivate", "listingStatus", "minTicketsPerParticipant",
  "minTicketsIsMandatory", "freeShipping", "loopTotal",
];

/** Abre la próxima vuelta si la serie todavía no terminó. Nunca lanza. */
export async function openNextLoopRound(raffleId, { now = new Date() } = {}) {
  try {
    const r = await prisma.raffle.findUnique({ where: { id: raffleId } });
    if (!r?.loopTotal || !r.loopIndex || r.loopIndex >= r.loopTotal) return null;
    if (!r.winnerParticipationId) return null; // solo después de un sorteo real

    const parentId = r.loopParentId || r.id;
    const nextIndex = r.loopIndex + 1;

    // Misma duración que la vuelta anterior, si tenía fecha límite
    let endsAt = null;
    const start = r.publishedAt || r.createdAt;
    if (r.endsAt && start) endsAt = new Date(now.getTime() + (new Date(r.endsAt) - new Date(start)));

    const data = Object.fromEntries(COPY_FIELDS.map((k) => [k, r[k]]));
    let next;
    try {
      next = await prisma.raffle.create({
        data: {
          ...data,
          status: "ACTIVE",
          publishedAt: now,
          startsAt: null,
          endsAt,
          loopIndex: nextIndex,
          loopParentId: parentId,
        },
        select: { id: true, title: true },
      });
    } catch (e) {
      if (e?.code === "P2002") return null; // otra ejecución ya la abrió
      throw e;
    }

    const label = `vuelta ${nextIndex} de ${r.loopTotal}`;
    await prisma.notification
      .create({
        data: {
          userId: r.ownerId,
          type: "SYSTEM_ALERT",
          subtype: "LOOP_NEXT_ROUND",
          title: "🔁 Se abrió la siguiente vuelta",
          message: `"${r.title}": se abrió la ${label}.`,
          actionUrl: `/sorteo/${next.id}`,
          isActionable: true,
          raffleId: next.id,
        },
      })
      .catch(() => {});

    await notifyRaffleParticipants(prisma, raffleId, {
      subtype: "LOOP_NEXT_ROUND",
      title: "🔁 ¡Otra oportunidad!",
      message: `"${r.title}" abrió la ${label}. Mismo premio, cupo nuevo.`,
      actionUrl: `/sorteo/${next.id}`,
      exceptUserIds: [r.winnerId].filter(Boolean),
    });

    return { id: next.id, loopIndex: nextIndex, loopTotal: r.loopTotal };
  } catch (e) {
    console.error(`[loop] no se pudo abrir la siguiente vuelta de ${raffleId}:`, e?.message || e);
    return null;
  }
}

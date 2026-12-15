// src/services/expiry.service.js
// Sorteos que llegan a su fecha límite sin completar el cupo.
//
// - El sorteo pasa a CANCELLED (nunca se sortea con cupo incompleto).
// - Cada ticket vuelve a su dueño como crédito: queda AVAILABLE, sin sorteo,
//   y sirve para cualquier otro sorteo. No se devuelve plata.
// - Se avisa a cada participante (con cuántos tickets recuperó) y al organizador.
// - Un sorteo que llegó a llenarse (READY_TO_DRAW) no vence: se sortea igual.
// - También rescata sorteos viejos que quedaron FINISHED sin ganador por la lógica anterior.

import prisma from "@/lib/prisma";
import { planDraw } from "@/services/draw.service";
import { DRAW_METHOD } from "@/lib/draw-algorithm";
import { notifyRaffleParticipants, fmtTimeAR } from "@/services/notify.service";

/**
 * "Me arriesgo": al llegar la fecha límite se cierra y se programa el sorteo con los que haya.
 * Necesita al menos 2 personas distintas. Con 1 sola: se sortea solo si el organizador marcó
 * "le entrego el premio igual"; si no, vence como siempre (devuelve los tickets).
 */
async function drawAtDeadlineIfDue(raffleId, now) {
  const r = await prisma.raffle.findUnique({
    where: { id: raffleId },
    select: {
      drawAtDeadline: true,
      singleParticipantOk: true,
      ownerId: true,
      title: true,
      _count: { select: { participations: { where: { isActive: true } } } },
    },
  });
  if (!r?.drawAtDeadline || r._count.participations < 1) return null;
  const people = await prisma.participation.findMany({
    where: { raffleId, isActive: true },
    select: { ticket: { select: { userId: true } } },
  });
  const uniquePeople = new Set(people.map((p) => p.ticket?.userId).filter(Boolean)).size;
  if (uniquePeople < 2 && !(uniquePeople === 1 && r.singleParticipantOk)) return null;
  const plan = planDraw({ now });
  const res = await prisma.raffle.updateMany({
    where: { id: raffleId, status: { in: OPEN_STATUSES }, winnerParticipationId: null, endsAt: { lte: now } },
    data: { status: "READY_TO_DRAW", drawAt: plan.drawAt, drandRound: plan.drandRound, drawMethod: DRAW_METHOD },
  });
  if (res.count !== 1) return null;
  await notifyRaffleParticipants(prisma, raffleId, {
    subtype: "RAFFLE_READY_TO_DRAW",
    title: "⏱ ¡Llegó la hora del sorteo!",
    message: `Se sortea a las ${fmtTimeAR(plan.drawAt)} con ${r._count.participations} participaciones. Miralo en vivo.`,
    actionUrl: `/sorteo/${raffleId}/en-vivo`,
  }).catch(() => {});
  return { expired: false, drawScheduled: true, participants: r._count.participations, ...plan };
}

const OPEN_STATUSES = ["PUBLISHED", "ACTIVE"];

/** Sorteos vencidos sin ganador (abiertos, o cerrados sin sortear por el código viejo). */
function expiredWhere(now, extra = {}) {
  return {
    endsAt: { lte: now },
    winnerParticipationId: null,
    OR: [{ status: { in: OPEN_STATUSES } }, { status: "FINISHED", drawnAt: null }],
    ...extra,
  };
}

async function notify(tx, data) {
  try {
    await tx.notification.create({ data: { isActionable: true, type: "SYSTEM_ALERT", ...data } });
  } catch (e) {
    console.warn("[expiry] aviso no enviado:", e?.message || e);
  }
}

/**
 * Vence un sorteo si corresponde y devuelve los tickets.
 * Idempotente y seguro ante ejecuciones simultáneas (cierre condicional).
 */
export async function expireRaffleIfDue(raffleId, { now = new Date() } = {}) {
  try {
    const deadline = await drawAtDeadlineIfDue(raffleId, now);
    if (deadline) return deadline;
    return await prisma.$transaction(
      async (tx) => {
        const claim = await tx.raffle.updateMany({
          where: expiredWhere(now, { id: raffleId }),
          data: { status: "CANCELLED" },
        });
        if (claim.count !== 1) return { expired: false };

        const raffle = await tx.raffle.findUnique({
          where: { id: raffleId },
          select: { id: true, title: true, ownerId: true },
        });

        const parts = await tx.participation.findMany({
          where: { raffleId },
          select: { id: true, ticketId: true, ticket: { select: { userId: true } } },
        });

        // Liberar los tickets: vuelven a ser genéricos y usables en otro sorteo.
        // La participación se borra porque un ticket solo puede tener una (ticketId único).
        const ticketIds = parts.map((p) => p.ticketId);
        if (ticketIds.length) {
          await tx.participation.deleteMany({ where: { raffleId } });
          await tx.ticket.updateMany({
            where: { id: { in: ticketIds } },
            data: { raffleId: null, status: "AVAILABLE", isUsed: false, isWinner: false },
          });
        }

        // Un aviso por persona con la cantidad de tickets que recuperó
        const perUser = new Map();
        for (const p of parts) {
          const u = p.ticket?.userId;
          if (u) perUser.set(u, (perUser.get(u) || 0) + 1);
        }
        for (const [userId, n] of perUser) {
          await notify(tx, {
            userId,
            subtype: "RAFFLE_EXPIRED_TICKETS_RETURNED",
            title: "🎟️ Te devolvimos tus tickets",
            message: `"${raffle.title}" venció sin completar el cupo. Recuperaste ${n} ${n === 1 ? "ticket" : "tickets"} para usar en otro sorteo.`,
            actionUrl: "/mis-tickets",
            raffleId,
          });
        }
        await notify(tx, {
          userId: raffle.ownerId,
          subtype: "RAFFLE_EXPIRED",
          title: "⌛ Tu sorteo venció sin completarse",
          message: `"${raffle.title}" llegó a la fecha límite sin completar el cupo. Se cerró y los participantes recuperaron sus tickets.`,
          actionUrl: `/sorteo/${raffleId}`,
          raffleId,
        });

        return { expired: true, ticketsReturned: ticketIds.length, users: perUser.size };
      },
      { timeout: 30000 }
    );
  } catch (e) {
    console.error(`[expiry] ${raffleId}:`, e?.message || e);
    return { expired: false, error: e?.message || String(e) };
  }
}

/** Para el cron: vence todos los sorteos pasados de fecha. */
export async function runExpiredRaffles({ limit = 50, now = new Date() } = {}) {
  const due = await prisma.raffle.findMany({ where: expiredWhere(now), select: { id: true }, take: limit });
  const results = [];
  for (const { id } of due) results.push({ raffleId: id, ...(await expireRaffleIfDue(id, { now })) });
  return { checked: due.length, results };
}

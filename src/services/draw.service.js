// src/services/draw.service.js
// Motor único de sorteos. Todos los caminos (cupo lleno, página en vivo,
// botón del admin, cron) pasan por acá.
//
// Garantías:
// - Verificable: la semilla es una ronda pública de drand posterior al cierre del cupo.
// - Sin doble ejecución: el cierre se hace con un UPDATE condicional dentro de una
//   transacción; si dos procesos llegan a la vez, solo uno escribe. Además el
//   resultado es determinístico, así que ambos calcularían el mismo ganador.
// - Automático: no depende de que alguien abra la página (ver runDueDraws y /api/cron/draws).

import prisma from "@/lib/prisma";
import { roundAt, timeOfRound, fetchDrandRound, publicRoundUrl } from "@/lib/drand";
import { computeRanking, DRAW_METHOD } from "@/lib/draw-algorithm";
import { offerNext } from "@/services/prize.service";
import { notifyRaffleParticipants, fmtTimeAR } from "@/services/notify.service";
import { openNextLoopRound } from "@/services/loop.service";

const OPEN_STATUSES = ["PUBLISHED", "ACTIVE"];
const DEFAULT_COUNTDOWN_SECONDS = 60;

function countdownSeconds() {
  const n = Number(process.env.RAFFLES_DEFAULT_COUNTDOWN_SECONDS);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_COUNTDOWN_SECONDS;
}

/**
 * Calcula cuándo se sortea y con qué ronda de drand.
 * La ronda siempre es posterior a "ahora", así nadie conoce el azar al cerrar el cupo.
 */
export function planDraw({ now = new Date(), delaySeconds = countdownSeconds() } = {}) {
  const target = new Date(now.getTime() + Math.max(0, delaySeconds) * 1000);
  const drandRound = Math.max(roundAt(target), roundAt(now)) + 1;
  return { drandRound, drawAt: timeOfRound(drandRound) };
}

/**
 * Cierra el cupo y programa el sorteo (ACTIVE/PUBLISHED → READY_TO_DRAW).
 * Idempotente: si ya estaba programado no lo vuelve a tocar.
 * Se puede pasar `tx` para usarlo dentro de otra transacción.
 */
export async function scheduleDrawIfFull(raffleId, { tx = prisma, delaySeconds } = {}) {
  const raffle = await tx.raffle.findUnique({
    where: { id: raffleId },
    select: {
      status: true,
      maxParticipants: true,
      drandRound: true,
      _count: { select: { participations: { where: { isActive: true } } } },
    },
  });
  if (!raffle) return { scheduled: false, reason: "RAFFLE_NOT_FOUND" };

  const parts = raffle._count.participations;
  const isFull = raffle.maxParticipants > 0 && parts >= raffle.maxParticipants;
  if (!OPEN_STATUSES.includes(raffle.status) || !isFull) {
    return { scheduled: false, reason: isFull ? "NOT_OPEN" : "NOT_FULL" };
  }

  const plan = planDraw({ delaySeconds });
  const res = await tx.raffle.updateMany({
    where: { id: raffleId, status: { in: OPEN_STATUSES }, drandRound: null },
    data: { status: "READY_TO_DRAW", drawAt: plan.drawAt, drandRound: plan.drandRound, drawMethod: DRAW_METHOD },
  });
  if (res.count !== 1) return { scheduled: false, reason: "ALREADY_SCHEDULED" };

  await notifyRaffleParticipants(tx, raffleId, {
    subtype: "RAFFLE_READY_TO_DRAW",
    title: "🎯 ¡Se completó el cupo!",
    message: `El sorteo se hace a las ${fmtTimeAR(plan.drawAt)}. Miralo en vivo.`,
    actionUrl: `/sorteo/${raffleId}/en-vivo`,
  });
  return { scheduled: true, ...plan, participants: parts };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ejecuta el sorteo si corresponde.
 * @param {string} raffleId
 * @param {{ manual?: boolean, waitMs?: number }} opts
 *   manual: permite sortear un sorteo abierto sin cupo lleno (solo dueño/admin, lo valida la ruta).
 *   waitMs: si la ronda de drand todavía no salió, espera hasta este tiempo.
 * @returns {Promise<{ status: "DRAWN"|"ALREADY_DRAWN"|"PENDING"|"NOT_READY", ... }>}
 */
export async function executeDraw(raffleId, { manual = false, waitMs = 0 } = {}) {
  let raffle = await prisma.raffle.findUnique({
    where: { id: raffleId },
    select: { id: true, status: true, drandRound: true, drawAt: true, winnerParticipationId: true },
  });
  if (!raffle) throw new Error("RAFFLE_NOT_FOUND");
  if (raffle.winnerParticipationId) return { status: "ALREADY_DRAWN" };

  // Sorteo manual antes de llenar el cupo: se cierra ahora con una ronda futura.
  if (manual && OPEN_STATUSES.includes(raffle.status)) {
    const count = await prisma.participation.count({ where: { raffleId, isActive: true } });
    if (count < 2) return { status: "NOT_READY", reason: "MIN_2_PARTICIPANTS" };
    const plan = planDraw({ delaySeconds: 0 });
    await prisma.raffle.updateMany({
      where: { id: raffleId, status: { in: OPEN_STATUSES } },
      data: { status: "READY_TO_DRAW", drawAt: plan.drawAt, drandRound: plan.drandRound, drawMethod: DRAW_METHOD },
    });
    raffle = { ...raffle, status: "READY_TO_DRAW", ...plan };
  }

  if (raffle.status !== "READY_TO_DRAW") return { status: "NOT_READY", reason: `STATUS_${raffle.status}` };

  // Sorteos programados antes de este cambio: se les asigna una ronda futura una sola vez.
  if (!raffle.drandRound) {
    const plan = planDraw({ delaySeconds: 0 });
    await prisma.raffle.updateMany({
      where: { id: raffleId, drandRound: null, winnerParticipationId: null },
      data: { drandRound: plan.drandRound, drawAt: plan.drawAt, drawMethod: DRAW_METHOD },
    });
    raffle = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, status: true, drandRound: true, drawAt: true, winnerParticipationId: true },
    });
  }

  const roundTime = timeOfRound(raffle.drandRound).getTime();
  const remaining = roundTime - Date.now();
  if (remaining > 0) {
    if (remaining > waitMs) return { status: "PENDING", drawAt: raffle.drawAt, drandRound: raffle.drandRound };
    await sleep(remaining + 500);
  }

  const beacon = await fetchDrandRound(raffle.drandRound);
  if (!beacon) return { status: "PENDING", drawAt: raffle.drawAt, drandRound: raffle.drandRound, reason: "DRAND_UNAVAILABLE" };

  // La lista está congelada: con READY_TO_DRAW no se aceptan más participaciones.
  const participations = await prisma.participation.findMany({
    where: { raffleId, isActive: true },
    select: { id: true, ticketId: true, ticket: { select: { code: true, userId: true } } },
  });
  if (participations.length === 0) return { status: "NOT_READY", reason: "NO_PARTICIPANTS" };

  const ranking = computeRanking({
    raffleId,
    randomness: beacon.randomness,
    entries: participations.map((p) => ({ ...p, code: p.ticket?.code || p.id })),
  });
  const winner = ranking[0];
  const now = new Date();

  try {
    await prisma.$transaction(
      async (tx) => {
        // Cierre atómico: solo un proceso puede pasar de "sin ganador" a "con ganador".
        const claim = await tx.raffle.updateMany({
          where: { id: raffleId, status: "READY_TO_DRAW", winnerParticipationId: null },
          data: {
            status: "FINISHED",
            drawnAt: now,
            winnerParticipationId: winner.id,
            winnerId: winner.ticket?.userId ?? null,
            winningTicket: winner.code,
            drandRandomness: beacon.randomness,
            drawMethod: DRAW_METHOD,
          },
        });
        if (claim.count !== 1) throw new Error("ALREADY_DRAWN");

        for (let i = 0; i < ranking.length; i++) {
          await tx.participation.update({
            where: { id: ranking[i].id },
            data: { drawOrder: i + 1, isWinner: i === 0 },
          });
        }
        await tx.ticket.update({ where: { id: winner.ticketId }, data: { status: "WINNER", isWinner: true } });
        const loserIds = ranking.slice(1).map((p) => p.ticketId);
        if (loserIds.length) {
          await tx.ticket.updateMany({ where: { id: { in: loserIds } }, data: { status: "LOST" } });
        }

        // El ganador recibe la oferta del premio con plazo para reclamar (y avisos).
        await offerNext(tx, raffleId, 1, { now });

        // Resultado para el resto (el ganador ya recibió su aviso).
        await notifyRaffleParticipants(tx, raffleId, {
          subtype: "RAFFLE_FINISHED",
          title: "🏁 Terminó el sorteo",
          message: `Salió el ticket ${winner.code}. Mirá el resultado y tu lugar en el ranking.`,
          actionUrl: `/sorteo/${raffleId}/en-vivo`,
          exceptUserIds: [winner.ticket?.userId],
        });
      },
      { timeout: 30000 }
    );
  } catch (e) {
    if (e?.message === "ALREADY_DRAWN") return { status: "ALREADY_DRAWN" };
    throw e;
  }

  // Sorteo en loop: abrir la siguiente vuelta (si corresponde)
  const nextRound = await openNextLoopRound(raffleId);

  return {
    status: "DRAWN",
    raffleId,
    drandRound: beacon.round,
    randomness: beacon.randomness,
    verifyUrl: publicRoundUrl(beacon.round),
    order: ranking.map((p) => p.id), // [ganador, 2°, 3°, ...]
    winner: { participationId: winner.id, ticketId: winner.ticketId, ticketCode: winner.code, userId: winner.ticket?.userId },
    totalParticipants: ranking.length,
    drawnAt: now,
    nextRound,
  };
}

/** Chequeo barato para llamar desde páginas y consultas frecuentes. Nunca lanza. */
export async function drawIfDue(raffleId) {
  try {
    const r = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { status: true, drawAt: true, winnerParticipationId: true },
    });
    if (!r || r.winnerParticipationId || r.status !== "READY_TO_DRAW") return null;
    if (r.drawAt && r.drawAt.getTime() > Date.now()) return null;
    return await executeDraw(raffleId);
  } catch (e) {
    console.error(`[draw] drawIfDue ${raffleId}:`, e?.message || e);
    return null;
  }
}

/** Ejecuta todos los sorteos vencidos (para el cron). */
export async function runDueDraws({ limit = 20 } = {}) {
  const due = await prisma.raffle.findMany({
    where: { status: "READY_TO_DRAW", winnerParticipationId: null, OR: [{ drawAt: null }, { drawAt: { lte: new Date() } }] },
    select: { id: true },
    take: limit,
  });
  const results = [];
  for (const { id } of due) {
    try {
      const r = await executeDraw(id);
      results.push({ raffleId: id, status: r.status });
    } catch (e) {
      results.push({ raffleId: id, status: "ERROR", error: e?.message || String(e) });
    }
  }
  return { checked: due.length, results };
}

// src/services/raffles.service.js - MEJORADO (mantiene compatibilidad)
import 'server-only';
import prisma from '@/lib/prisma';

import { scheduleDrawIfFull, executeDraw, runDueDraws } from './draw.service';

/**
 * Programa el sorteo cuando se llena el cupo.
 * Delegado al motor único (draw.service): fija una ronda futura de drand.
 */
export async function maybeTriggerAutoDraw(raffleId, _opts = {}) {
  try {
    const r = await scheduleDrawIfFull(raffleId);
    return r.scheduled
      ? { updated: true, newStatus: 'READY_TO_DRAW', drawAt: r.drawAt, drandRound: r.drandRound, participants: r.participants, reason: 'CAPACITY_REACHED' }
      : { updated: false, reason: r.reason };
  } catch (error) {
    console.error('❌ Error en maybeTriggerAutoDraw:', error);
    return { updated: false, error: error.message };
  }
}

/**
 * Ejecuta los sorteos vencidos (para cron).
 */
export async function executeReadyDraws() {
  try {
    const { results } = await runDueDraws();
    return {
      executed: results.filter((x) => x.status === 'DRAWN').length,
      failed: results.filter((x) => x.status === 'ERROR').length,
      results,
    };
  } catch (error) {
    console.error('❌ Error en executeReadyDraws:', error);
    return { executed: 0, failed: 0, results: [], error: error.message };
  }
}

/**
 * Ejecuta un sorteo (verificable con drand) y devuelve el ganador.
 * Si la ronda de drand todavía no salió, espera unos segundos.
 */
export async function drawRaffle(raffleId) {
  const r = await executeDraw(raffleId, { manual: true, waitMs: 8000 });
  if (r.status === 'DRAWN') return { ...r.winner, executedAt: r.drawnAt };
  if (r.status === 'ALREADY_DRAWN') throw new Error('Sorteo ya fue ejecutado anteriormente');
  if (r.status === 'PENDING') throw new Error('El azar público (drand) todavía no está disponible; reintentá en unos segundos');
  throw new Error(`Sorteo no está listo (${r.reason || r.status})`);
}

/**
 * Helper de estado de rifa (para UI o debugging)
 */
export async function checkRaffleStatus(raffleId) {
  const raffle = await prisma.raffle.findUnique({
    where: { id: raffleId },
    select: {
      id: true,
      status: true,
      drawAt: true,
      drawnAt: true,
      maxParticipants: true,
      _count: { select: { participations: true } },
    },
  });

  if (!raffle) return null;

  const now = new Date();
  const capacity = raffle.maxParticipants ?? 0;
  const parts = raffle._count?.participations ?? 0;
  const isFull = capacity > 0 && parts >= capacity;
  const isReady = raffle.status === 'READY_TO_DRAW';
  const canExecute = isReady && raffle.drawAt && now >= raffle.drawAt && !raffle.drawnAt;

  return {
    ...raffle,
    participants: parts,
    isFull,
    isReady,
    canExecute,
  };
}

/**
 * Ejecutar sorteo manual (para endpoint/admin).
 * - Reusa drawRaffle()
 */
export async function executeManualDraw(raffleId, adminUserId = null) {
  try {
    console.log(`🎲 Ejecutando sorteo manual ${raffleId}...`);

    // Validaciones livianas previas (opcional)
    const pre = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: {
        id: true,
        title: true,
        status: true,
        drawnAt: true,
        winnerParticipationId: true,
        _count: { select: { participations: true } },
      },
    });

    if (!pre) throw new Error('Sorteo no encontrado');
    if (pre.drawnAt || pre.winnerParticipationId) {
      throw new Error('Sorteo ya fue ejecutado anteriormente');
    }
    if (!['ACTIVE', 'PUBLISHED', 'READY_TO_DRAW'].includes(pre.status)) {
      throw new Error(`Sorteo no está disponible para ejecutar (status: ${pre.status})`);
    }
    if ((pre._count?.participations ?? 0) < 1) {
      throw new Error('No hay participaciones suficientes para el sorteo');
    }

    const winner = await drawRaffle(raffleId);

    return {
      raffleId,
      title: pre.title,
      winner,
      totalParticipants: pre._count?.participations ?? 0,
      executedBy: adminUserId,
      executedAt: new Date(),
    };
  } catch (error) {
    console.error(`❌ Error en sorteo manual ${raffleId}:`, error);
    throw error;
  }
}

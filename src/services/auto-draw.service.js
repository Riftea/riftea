// src/services/auto-draw.service.js
// Compatibilidad: toda la lógica vive en draw.service (sorteo verificable con drand).
import prisma from '@/lib/prisma';
import { scheduleDrawIfFull, executeDraw, runDueDraws } from './draw.service';

export class AutoDrawService {
  /** Programa los sorteos activos que ya llenaron el cupo. */
  static async checkAndScheduleDraws() {
    try {
      const candidates = await prisma.raffle.findMany({
        where: { status: { in: ['ACTIVE', 'PUBLISHED'] }, drandRound: null },
        select: { id: true, title: true },
      });
      const updates = [];
      for (const r of candidates) {
        const res = await scheduleDrawIfFull(r.id);
        if (res.scheduled) {
          updates.push({ raffleId: r.id, title: r.title, action: 'scheduled', drawAt: res.drawAt, drandRound: res.drandRound, participations: res.participants });
        }
      }
      return updates;
    } catch (error) {
      console.error('❌ Error en checkAndScheduleDraws:', error);
      return [];
    }
  }

  /** Ejecuta los sorteos vencidos. */
  static async executeReadyDraws() {
    try {
      const { results } = await runDueDraws();
      return {
        executed: results.filter((r) => r.status === 'DRAWN').length,
        failed: results.filter((r) => r.status === 'ERROR').length,
        results,
      };
    } catch (error) {
      console.error('❌ Error en executeReadyDraws:', error);
      return { executed: 0, failed: 0, results: [], error: error.message };
    }
  }

  /** Ejecuta un sorteo específico (debe estar READY_TO_DRAW). */
  static async executeSingleDraw(raffleId) {
    const r = await executeDraw(raffleId, { waitMs: 8000 });
    if (r.status !== 'DRAWN') throw new Error(`Sorteo no ejecutado (${r.reason || r.status})`);
    return { raffleId, winner: r.winner, totalParticipants: r.totalParticipants, executedAt: r.drawnAt };
  }

  static async maybeTriggerAutoDraw(raffleId) {
    const r = await scheduleDrawIfFull(raffleId);
    return { updated: r.scheduled, newStatus: r.scheduled ? 'READY_TO_DRAW' : undefined, drawAt: r.drawAt };
  }
}

export async function maybeTriggerAutoDraw(raffleId) {
  return AutoDrawService.maybeTriggerAutoDraw(raffleId);
}

export default AutoDrawService;

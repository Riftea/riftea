export const runtime = 'nodejs';
// src/app/api/raffles/[id]/update-status/route.js
export const dynamic = 'force-dynamic';

import prisma from '@/lib/prisma';
import { planDraw } from '@/services/draw.service';
import { DRAW_METHOD } from '@/lib/draw-algorithm';
import { notifyRaffleParticipants, fmtTimeAR } from '@/services/notify.service';
import { expireRaffleIfDue } from '@/services/expiry.service';

export async function POST(req, { params }) {
  try {
    const resolvedParams = (await params) || params || {};
    const { id } = resolvedParams;
    
    if (!id) {
      return Response.json({ error: 'Falta id' }, { status: 400 });
    }

    // Si venció sin completar el cupo: se cancela y se devuelven los tickets
    const expiry = await expireRaffleIfDue(id);
    if (expiry.expired) {
      return Response.json({
        success: true,
        raffle: { id, newStatus: 'CANCELLED', changed: true, changes: ['→ CANCELLED (venció sin completar el cupo; tickets devueltos)'] },
      });
    }

    // Usar transacción para consistencia
    const result = await prisma.$transaction(async (tx) => {
      // Obtener raffle con conteo actual
      const raffle = await tx.raffle.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          maxParticipants: true,
          drawAt: true,
          drandRound: true,
          startsAt: true,
          endsAt: true,
          _count: { select: { participations: true } }
        },
      });

      if (!raffle) {
        throw new Error('RAFFLE_NOT_FOUND');
      }

      const now = new Date();
      const currentParticipations = raffle._count.participations;
      const isFull = raffle.maxParticipants && currentParticipations >= raffle.maxParticipants;
      
      let newStatus = raffle.status;
      let newDrawAt = raffle.drawAt;
      let shouldUpdate = false;
      let plan = null;
      const changes = [];

      // 1. Verificar transición PUBLISHED → ACTIVE
      if (newStatus === 'PUBLISHED' && raffle.startsAt && now >= new Date(raffle.startsAt)) {
        newStatus = 'ACTIVE';
        shouldUpdate = true;
        changes.push('PUBLISHED → ACTIVE (fecha de inicio alcanzada)');
      }

      // 2. Verificar transición ACTIVE → READY_TO_DRAW (capacidad llena)
      if (isFull && newStatus === 'ACTIVE') {
        newStatus = 'READY_TO_DRAW';
        shouldUpdate = true;
        changes.push(`ACTIVE → READY_TO_DRAW (capacidad llena: ${currentParticipations}/${raffle.maxParticipants})`);
        
        // Programar con una ronda futura de drand (azar público verificable)
        if (!raffle.drandRound) {
          plan = planDraw({ now });
          newDrawAt = plan.drawAt;
          changes.push(`Sorteo programado para ${newDrawAt.toISOString()} (drand ronda ${plan.drandRound})`);
        }
      }

      // 3. La fecha de fin ya no cierra el sorteo acá: si venció sin llenarse lo maneja
      //    expireRaffleIfDue (arriba); si se llenó, se sortea igual.

      // Actualizar si hay cambios
      if (shouldUpdate) {
        const updateData = { status: newStatus, updatedAt: now };
        if (newDrawAt !== raffle.drawAt) {
          updateData.drawAt = newDrawAt;
        }
        if (plan) {
          updateData.drandRound = plan.drandRound;
          updateData.drawMethod = DRAW_METHOD;
        }

        await tx.raffle.update({
          where: { id },
          data: updateData,
        });

        console.log(`✅ Sorteo ${id} actualizado:`, changes.join(', '));
      }

      return {
        id: raffle.id,
        previousStatus: raffle.status,
        newStatus,
        changed: shouldUpdate,
        changes,
        drawAt: newDrawAt,
        participationsCount: currentParticipations,
        isFull,
      };
    });

    if (result.changed && result.newStatus === 'READY_TO_DRAW' && result.previousStatus !== 'READY_TO_DRAW') {
      await notifyRaffleParticipants(prisma, id, {
        subtype: 'RAFFLE_READY_TO_DRAW',
        title: '🎯 ¡Se completó el cupo!',
        message: `El sorteo se hace a las ${fmtTimeAR(result.drawAt)}. Miralo en vivo.`,
        actionUrl: `/sorteo/${id}/en-vivo`,
      });
    }

    return Response.json({
      success: true,
      raffle: result,
    });

  } catch (error) {
    console.error('❌ Error en POST /api/raffles/[id]/update-status:', error);
    
    if (error.message === 'RAFFLE_NOT_FOUND') {
      return Response.json({ error: 'Sorteo no encontrado' }, { status: 404 });
    }

    return Response.json({
      error: 'Error interno del servidor',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined,
    }, { status: 500 });
  }
}
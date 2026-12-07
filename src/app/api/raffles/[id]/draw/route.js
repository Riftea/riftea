export const runtime = 'nodejs';
// app/api/raffles/[id]/draw/route.js
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { executeDraw, drawIfDue, planDraw } from '@/services/draw.service';
import { expireRaffleIfDue } from '@/services/expiry.service';
import { DRAW_METHOD } from '@/lib/draw-algorithm';
import { DRAND_CHAIN_HASH, publicRoundUrl } from '@/lib/drand';
import { PUBLIC_USER_SELECT, toPublicUser } from '@/lib/public-user';

function normRole(r) {
  return String(r || '').toUpperCase().replace(/[\s-]/g, '_');
}

const RAFFLE_SELECT = {
  id: true,
  status: true,
  maxParticipants: true,
  drawAt: true,
  drawnAt: true,
  drandRound: true,
  drandRandomness: true,
  drawMethod: true,
  winnerParticipationId: true,
};

/** Datos públicos para que cualquiera verifique el sorteo. */
function verification(raffle) {
  if (!raffle?.drandRound) return null;
  return {
    method: raffle.drawMethod || DRAW_METHOD,
    source: 'drand quicknet',
    chainHash: DRAND_CHAIN_HASH,
    round: raffle.drandRound,
    roundUrl: publicRoundUrl(raffle.drandRound),
    randomness: raffle.drandRandomness || null,
    howTo:
      'Ordená los códigos de ticket alfabéticamente y mezclalos con Fisher–Yates usando ' +
      'HMAC-SHA256(clave = randomness de la ronda). El primero es el ganador. ' +
      'Script: node scripts/verify-draw.mjs <url-del-sitio> <id-del-sorteo>',
  };
}

function raffleOut(raffle) {
  return {
    id: raffle.id,
    status: raffle.status,
    maxParticipants: raffle.maxParticipants,
    drawAt: raffle.drawAt,
    drawnAt: raffle.drawnAt,
    winnerParticipationId: raffle.winnerParticipationId || null,
    drandRound: raffle.drandRound ?? null,
    drandRandomness: raffle.drandRandomness ?? null,
    // Campos que ya usa la página en vivo (se muestran en "Transparencia")
    drawSeedHash: raffle.drandRound ? `drand:quicknet:ronda ${raffle.drandRound}` : null,
    drawSeedReveal: raffle.drandRandomness || null,
    verification: verification(raffle),
  };
}

/* =========================================================
   GET → estado del sorteo. Si ya venció el horario, lo ejecuta
   (con la ronda de drand fijada al cerrar el cupo).
   ========================================================= */
export async function GET(_req, { params }) {
  try {
    const { id: raffleId } = await params;

    await drawIfDue(raffleId);
    await expireRaffleIfDue(raffleId);

    const raffle = await prisma.raffle.findUnique({ where: { id: raffleId }, select: RAFFLE_SELECT });
    if (!raffle) {
      return NextResponse.json({ ok: false, error: 'Sorteo no encontrado' }, { status: 404 });
    }

    let items = await prisma.participation.findMany({
      where: { raffleId },
      select: {
        id: true,
        createdAt: true,
        isWinner: true,
        drawOrder: true,
        ticket: { select: { code: true, user: { select: PUBLIC_USER_SELECT } } },
      },
      orderBy: raffle.drawnAt ? [{ drawOrder: 'asc' }, { createdAt: 'asc' }] : [{ createdAt: 'asc' }],
    });

    if (raffle.drawnAt) {
      items = items.slice().sort((a, b) => {
        const da = a.drawOrder ?? Number.MAX_SAFE_INTEGER;
        const db = b.drawOrder ?? Number.MAX_SAFE_INTEGER;
        return da !== db ? da - db : new Date(a.createdAt) - new Date(b.createdAt);
      });
    }

    const participants = items.map((p) => ({
      id: p.id,
      ticketCode: p.ticket?.code || null,
      user: toPublicUser(p.ticket?.user),
      isWinner: p.isWinner,
      drawOrder: p.drawOrder ?? null,
      createdAt: p.createdAt,
    }));

    return NextResponse.json({ ok: true, raffle: raffleOut(raffle), participants }, { status: 200 });
  } catch (e) {
    console.error('DRAW GET error:', e);
    return NextResponse.json({ ok: false, error: 'Error al cargar estado del sorteo' }, { status: 500 });
  }
}

/* ============================
   POST (dueño o admin)
   - { action: "schedule", minutesFromNow?: number } → cierra y programa con ronda futura
   - { action: "commit" } → devuelve la ronda de drand comprometida (si existe)
   - { action: "run" }    → ejecuta ahora (espera la ronda si faltan segundos)
   ============================ */
export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }

  try {
    const { id: raffleId } = await params;
    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    const raffle = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { ...RAFFLE_SELECT, ownerId: true },
    });
    if (!raffle) {
      return NextResponse.json({ ok: false, error: 'Sorteo no encontrado' }, { status: 404 });
    }

    const roleStr = normRole(session.user?.role);
    const isOwner = session.user.id === raffle.ownerId;
    const isAdmin = ['ADMIN', 'SUPERADMIN', 'SUPER_ADMIN'].includes(roleStr);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 403 });
    }

    if (['CANCELLED', 'FINISHED', 'COMPLETED'].includes(raffle.status) && action !== 'commit') {
      return NextResponse.json(
        { ok: false, error: `Estado actual no permite operar (${raffle.status})` },
        { status: 400 }
      );
    }

    /* ====== 1) Programar ====== */
    if (action === 'schedule') {
      if (raffle.drandRound) {
        return NextResponse.json({
          ok: true,
          message: 'El sorteo ya está programado',
          drawAt: raffle.drawAt,
          status: raffle.status,
          commitment: `drand:quicknet:ronda ${raffle.drandRound}`,
        });
      }
      const count = await prisma.participation.count({ where: { raffleId, isActive: true } });
      if (count < 2) {
        return NextResponse.json(
          { ok: false, error: 'Se requieren al menos 2 participaciones para sortear' },
          { status: 400 }
        );
      }
      const minutes = Number.isFinite(+body?.minutesFromNow) ? Math.max(1, +body.minutesFromNow) : 3;
      const plan = planDraw({ delaySeconds: minutes * 60 });
      const res = await prisma.raffle.updateMany({
        where: { id: raffleId, status: { in: ['PUBLISHED', 'ACTIVE'] }, drandRound: null },
        data: { status: 'READY_TO_DRAW', drawAt: plan.drawAt, drandRound: plan.drandRound, drawMethod: DRAW_METHOD },
      });
      if (res.count !== 1) {
        return NextResponse.json({ ok: false, error: 'No se pudo programar (estado cambió)' }, { status: 409 });
      }
      return NextResponse.json({
        ok: true,
        message: `Sorteo programado en ${minutes} minutos`,
        drawAt: plan.drawAt,
        status: 'READY_TO_DRAW',
        commitment: `drand:quicknet:ronda ${plan.drandRound}`,
      });
    }

    /* ====== 2) Compromiso: con drand, es la ronda fijada al cerrar ====== */
    if (action === 'commit') {
      return NextResponse.json({
        ok: true,
        message: raffle.drandRound ? 'Ronda de drand comprometida' : 'Se fija al cerrar el cupo',
        commitment: raffle.drandRound ? `drand:quicknet:ronda ${raffle.drandRound}` : null,
        reveal: raffle.drandRandomness || null,
      });
    }

    /* ====== 3) Ejecutar ====== */
    if (action === 'run') {
      const r = await executeDraw(raffleId, { manual: true, waitMs: 8000 });

      if (r.status === 'NOT_READY') {
        const msg =
          r.reason === 'MIN_2_PARTICIPANTS'
            ? 'Se requieren al menos 2 participaciones para sortear'
            : `El sorteo no está listo (${r.reason || r.status})`;
        return NextResponse.json({ ok: false, error: msg }, { status: 400 });
      }
      if (r.status === 'PENDING') {
        return NextResponse.json(
          { ok: false, error: 'Esperando el azar público (drand). Reintentá en unos segundos.', drawAt: r.drawAt },
          { status: 425 }
        );
      }
      if (r.status === 'ALREADY_DRAWN') {
        return NextResponse.json({ ok: false, error: 'El sorteo ya fue ejecutado' }, { status: 400 });
      }

      const updated = await prisma.raffle.findUnique({ where: { id: raffleId }, select: RAFFLE_SELECT });
      return NextResponse.json({
        ok: true,
        message: 'Sorteo ejecutado',
        raffle: raffleOut(updated),
        commitment: `drand:quicknet:ronda ${r.drandRound}`,
        reveal: r.randomness,
        verifyUrl: r.verifyUrl,
        order: r.order, // [ganador, 2°, 3°, ...]
        eliminatedDesc: r.order.slice().reverse(), // para la animación: último eliminado → ... → ganador
      });
    }

    return NextResponse.json({ ok: false, error: 'Acción inválida' }, { status: 400 });
  } catch (e) {
    console.error('DRAW POST error:', e);
    return NextResponse.json({ ok: false, error: 'Error interno del servidor' }, { status: 500 });
  }
}

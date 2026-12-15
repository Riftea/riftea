export const runtime = 'nodejs';
// app/api/raffles/public/route.js
export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { TICKET_PRICE } from '@/lib/ticket.server';
import { getServerSession } from 'next-auth/next';
import { PUBLIC_USER_SELECT, toPublicUser } from '@/lib/public-user';
import { authOptions } from '@/lib/auth';

function toPosInt(v, def) {
  const n = Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : def;
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);

    // filtros y orden
    const qRaw = (searchParams.get('q') || '').trim();
    const sortByRaw = (searchParams.get('sortBy') || 'createdAt').toLowerCase();
    const orderRaw = (searchParams.get('order') || 'desc').toLowerCase();

    // Sanitizar order y sortBy
    const order = orderRaw === 'asc' ? 'asc' : 'desc';
    const sortBy = ['createdat', 'created_at', 'createdAt', 'participants', 'participations'].includes(sortByRaw)
      ? sortByRaw
      : 'createdAt';

    // show: available (en curso) | finalized | all. En "all", los finalizados van al final.
    const STATUS_BY_SHOW = {
      available: ['PUBLISHED', 'ACTIVE', 'READY_TO_DRAW'],
      finalized: ['FINISHED'],
      all: ['PUBLISHED', 'ACTIVE', 'READY_TO_DRAW', 'FINISHED'],
    };
    const showRaw = String(searchParams.get('show') || 'all');
    const show = STATUS_BY_SHOW[showRaw] ? showRaw : 'all';
    const page = Math.max(1, toPosInt(searchParams.get('page'), 1));
    const perPage = Math.min(toPosInt(searchParams.get('perPage'), 12), 50);

    // Superadmin con "ver ocultos" activado: ve también los ocultos (solo por link para el resto)
    let withHidden = false;
    if (searchParams.get('ocultos') === '1') {
      const session = await getServerSession(authOptions).catch(() => null);
      withHidden = String(session?.user?.role || '').toUpperCase() === 'SUPERADMIN';
    }

    // Catálogo público: solo listados públicos + APROBADOS + estados visibles
    const where = {
      ...(withHidden ? {} : { isPrivate: false, owner: { storePrivate: false } }),
      listingStatus: 'APPROVED',
      status: { in: STATUS_BY_SHOW[show] },
      ...(qRaw
        ? {
            OR: [
              { title: { contains: qRaw, mode: 'insensitive' } },
              { description: { contains: qRaw, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    // Orden soportado en DB
    /** @type {any[]} */
    let orderBy = [{ createdAt: order }];
    if (sortBy === 'participants' || sortBy === 'participations') {
      // Ordena por cantidad de participaciones y, como desempate, por fecha de creación desc
      orderBy = [{ participations: { _count: order } }, { createdAt: 'desc' }];
    } else if (sortBy === 'createdat' || sortBy === 'created_at' || sortBy === 'createdAt') {
      orderBy = [{ createdAt: order }];
    }

    // Finalizados al final (el enum de estado ordena FINISHED después de los activos)
    if (show === 'all') orderBy = [{ status: 'asc' }, ...orderBy];

    const skip = (page - 1) * perPage;
    const take = perPage;

    const [total, rows] = await Promise.all([
      prisma.raffle.count({ where }),
      prisma.raffle.findMany({
        where,
        orderBy,
        skip,
        take,
        select: {
          id: true,
          title: true,
          description: true,
          imageUrl: true,
          prizeValue: true,
          maxParticipants: true,
          startsAt: true,
          endsAt: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          ownerId: true,
          isPrivate: true,
          owner: { select: { ...PUBLIC_USER_SELECT, role: true } },
          _count: { select: { participations: true, tickets: true } },
        },
      }),
    ]);

    // Adjuntar precio derivado del server (constante)
    // Organizador con nombre público (nunca el nombre real de Google) y su sello
    const items = rows.map((r) => ({
      ...r,
      // Los sorteos del superadmin se muestran como de "Riftea" (sorteo oficial)
      owner: r.owner
        ? r.owner.role === 'SUPERADMIN'
          ? { id: r.owner.id, name: 'Riftea', image: '/brand/riftea-icon.svg', verified: true, role: 'SUPERADMIN' }
          : toPublicUser(r.owner)
        : null,
      unitPrice: TICKET_PRICE,
    }));

    return NextResponse.json({
      success: true,
      page,
      perPage,
      total,
      items,
      meta: { ticketPrice: TICKET_PRICE, sortBy, order },
    });
  } catch (err) {
    console.error('GET /api/raffles/public error:', err);
    return NextResponse.json(
      { success: false, error: 'Error al listar sorteos públicos' },
      { status: 500 }
    );
  }
}

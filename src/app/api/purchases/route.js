export const runtime = 'nodejs';
// app/api/purchases/route.js - ALINEADO CON ticket.server.js (precio en .env)
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { TICKET_PRICE } from '@/lib/ticket.server';

function normalizeRole(session) {
  const r = session?.user?.role;
  return typeof r === 'string' ? r.toUpperCase() : '';
}

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'No autorizado. Debes iniciar sesión.', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true, role: true },
    });

    if (!dbUser) {
      return NextResponse.json(
        { error: 'Usuario no encontrado en la base de datos', code: 'USER_NOT_FOUND' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const {
      raffleId,
      ticketIds = [],
      paymentMethod = 'MANUAL',
      paymentDetails = {},
      totalAmount,
    } = body;

    if (!raffleId?.trim()) {
      return NextResponse.json(
        { error: 'ID de rifa requerido', code: 'VALIDATION_ERROR' },
        { status: 400 }
      );
    }

    if (!Array.isArray(ticketIds) || ticketIds.length === 0) {
      return NextResponse.json(
        { error: 'Se requiere al menos un ticket para crear una compra', code: 'VALIDATION_ERROR' },
        { status: 400 }
      );
    }

    const totalAmountInt = parseInt(totalAmount, 10);
    if (!Number.isInteger(totalAmountInt) || totalAmountInt <= 0) {
      return NextResponse.json(
        { error: 'El monto total debe ser un número entero positivo', code: 'VALIDATION_ERROR' },
        { status: 400 }
      );
    }

    const raffle = await prisma.raffle.findUnique({
      where: { id: raffleId.trim() },
      select: { id: true, title: true, status: true, ownerId: true },
    });

    if (!raffle) {
      return NextResponse.json(
        { error: 'Rifa no encontrada', code: 'RAFFLE_NOT_FOUND' },
        { status: 404 }
      );
    }

    const tickets = await prisma.ticket.findMany({
      where: {
        id: { in: ticketIds },
        raffleId: raffle.id,
        userId: dbUser.id,
        status: 'ACTIVE',
      },
    });

    if (tickets.length !== ticketIds.length) {
      return NextResponse.json(
        { error: 'Uno o más tickets no son válidos o no te pertenecen', code: 'INVALID_TICKETS' },
        { status: 400 }
      );
    }

    const calculatedTotal = tickets.length * TICKET_PRICE;
    if (calculatedTotal !== totalAmountInt) {
      return NextResponse.json(
        {
          error: `El monto total no coincide. Esperado: ${calculatedTotal}, Recibido: ${totalAmountInt}`,
          code: 'AMOUNT_MISMATCH',
        },
        { status: 400 }
      );
    }

    const purchase = await prisma.$transaction(async (tx) => {
      const newPurchase = await tx.purchase.create({
        data: {
          userId: dbUser.id,
          amount: totalAmountInt,
          currency: 'ARS',
          paymentMethod,
          paymentId: `MANUAL_${Date.now()}`,
          status: 'completed',
        },
      });

      await tx.ticket.updateMany({
        where: { id: { in: ticketIds } },
        data: { purchaseId: newPurchase.id, updatedAt: new Date() },
      });

      return newPurchase;
    });

    const completePurchase = await prisma.purchase.findUnique({
      where: { id: purchase.id },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
        tickets: {
          select: {
            id: true,
            code: true,
            status: true,
            raffle: { select: { id: true, title: true, imageUrl: true } },
          },
        },
      },
    });

    // Audit log (best-effort)
    try {
      await prisma.auditLog.create({
        data: {
          action: 'create_purchase',
          userId: dbUser.id,
          targetType: 'purchase',
          targetId: purchase.id,
          newValues: {
            raffleId: raffle.id,
            totalAmount: totalAmountInt,
            ticketCount: tickets.length,
            paymentMethod,
            priceType: 'INTEGER',
          },
        },
      });
    } catch {}

    // Notificación (best-effort)
    try {
      await prisma.notification.create({
        data: {
          userId: dbUser.id,
          type: 'PURCHASE_CONFIRMATION',
          title: 'Compra procesada exitosamente',
          message: `Tu compra de ${tickets.length} ticket(s) para "${raffle.title}" ha sido procesada exitosamente.`,
          raffleId: raffle.id,
        },
      });
    } catch {}

    return NextResponse.json(
      {
        success: true,
        message: 'Compra creada exitosamente',
        unitPrice: TICKET_PRICE,
        purchase: completePurchase,
        code: 'PURCHASE_CREATED',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating purchase:', error);
    return NextResponse.json(
      {
        error: 'Error interno del servidor',
        code: 'INTERNAL_SERVER_ERROR',
        details: process.env.NODE_ENV === 'development' ? String(error.message || error) : undefined,
      },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = Math.min(parseInt(searchParams.get('limit') || '10', 10), 50);
    const buyerId = searchParams.get('buyerId');
    const raffleId = searchParams.get('raffleId');
    const status = searchParams.get('status');
    const mine = searchParams.get('mine');
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');

    const skip = Math.max(0, (Math.max(1, page) - 1) * limit);

    const where = {};

    // Siempre con sesión. Solo admins pueden ver compras de otros.
    const sessionGet = await getServerSession(authOptions);
    if (!sessionGet?.user?.id) {
      return NextResponse.json({ error: 'No autorizado. Debes iniciar sesión.', code: 'UNAUTHORIZED' }, { status: 401 });
    }
    const roleGet = String(sessionGet.user.role || '').toUpperCase();
    const isAdminGet = roleGet === 'ADMIN' || roleGet === 'SUPERADMIN';
    // Un usuario común SIEMPRE ve solo sus compras, mande lo que mande en la URL
    if (!isAdminGet) {
      where.userId = sessionGet.user.id;
    }

    if (mine === '1' && isAdminGet) {
      const session = await getServerSession(authOptions);
      if (!session?.user?.email) {
        return NextResponse.json(
          { error: 'No autorizado. Debes iniciar sesión.', code: 'UNAUTHORIZED' },
          { status: 401 }
        );
      }

      const dbUser = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { id: true },
      });

      if (!dbUser) {
        return NextResponse.json(
          { error: 'Usuario no encontrado en la base de datos', code: 'USER_NOT_FOUND' },
          { status: 400 }
        );
      }

      where.userId = dbUser.id;
    } else if (buyerId && isAdminGet) {
      where.userId = buyerId;
    }

    if (raffleId) {
      where.tickets = { some: { raffleId } };
    }

    if (status && ['pending', 'completed', 'failed', 'refunded'].includes(status)) {
      where.status = status;
    }

    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom);
      if (dateTo) where.createdAt.lte = new Date(dateTo);
    }

    // Promise.all correctamente balanceado
    const [purchases, total] = await Promise.all([
      prisma.purchase.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }],
        include: {
          user: {
            select: { id: true, name: true, email: true, image: true },
          },
          tickets: {
            select: {
              id: true,
              code: true,
              status: true,
              raffle: {
                select: {
                  id: true,
                  title: true,
                  status: true,
                  imageUrl: true,
                  endsAt: true,
                },
              },
            },
          },
        },
      }),
      prisma.purchase.count({ where }),
    ]);

    const stats =
      purchases.length > 0
        ? {
            totalAmount: purchases.reduce((sum, p) => sum + (p.amount || 0), 0),
            totalTickets: purchases.reduce((sum, p) => sum + (p.tickets?.length || 0), 0),
            averagePurchase: Math.round(
              purchases.reduce((sum, p) => sum + (p.amount || 0), 0) / purchases.length
            ),
          }
        : null;

    return NextResponse.json({
      success: true,
      purchases,
      unitPrice: TICKET_PRICE,
      stats,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page < Math.ceil(total / limit),
        hasPrevPage: page > 1,
      },
      filters: { buyerId, raffleId, status, mine, dateFrom, dateTo },
      code: 'PURCHASES_FETCHED',
    });
  } catch (error) {
    console.error('Error fetching purchases:', error);
    return NextResponse.json(
      {
        error: 'Error al obtener las compras',
        code: 'FETCH_ERROR',
        details: process.env.NODE_ENV === 'development' ? String(error.message || error) : undefined,
      },
      { status: 500 }
    );
  }
}

// PUT y DELETE (cancelar, reembolsar, completar, borrar compras) se eliminaron: no los usaba ninguna pantalla,
// fallaban y permitían cambiar compras sin pasar por el flujo de pago. Las compras se aprueban por
// Mercado Pago o desde "Pagos por confirmar" (transferencias).

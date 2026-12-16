// src/app/api/admin/pending-count/route.js
// GET → cantidad real de publicaciones esperando moderación (solo admin/superadmin).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';

export async function GET() {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || '').toUpperCase();
  if (!session?.user?.id || (role !== 'ADMIN' && role !== 'SUPERADMIN')) {
    return Response.json({ count: 0 }, { status: 403 });
  }
  try {
    const [raffles, products, reports] = await Promise.all([
      prisma.raffle.count({ where: { listingStatus: 'PENDING' } }),
      // Igual que el panel: los tickets internos de sorteo no se moderan
      prisma.product.count({ where: { listingStatus: 'PENDING', type: { not: 'TICKET' } } }),
      prisma.report.count({ where: { status: 'OPEN' } }),
    ]);
    return Response.json({ count: raffles + products, raffles, products, reports });
  } catch (e) {
    console.error('GET /api/admin/pending-count error:', e);
    return Response.json({ count: 0 }, { status: 500 });
  }
}

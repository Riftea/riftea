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
    const count = await prisma.raffle.count({ where: { listingStatus: 'PENDING' } });
    return Response.json({ count });
  } catch (e) {
    console.error('GET /api/admin/pending-count error:', e);
    return Response.json({ count: 0 }, { status: 500 });
  }
}

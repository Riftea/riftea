// src/app/api/prizes/route.js
// GET → premios del usuario: los que ganó y los que tiene que entregar como organizador.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { listPrizesForUser, claimDays } from '@/services/prize.service';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }
  try {
    const data = await listPrizesForUser(session.user.id);
    return Response.json({ ok: true, claimDays: claimDays(), ...data });
  } catch (e) {
    console.error('GET /api/prizes error:', e);
    return Response.json({ ok: false, error: 'No se pudieron cargar los premios' }, { status: 500 });
  }
}

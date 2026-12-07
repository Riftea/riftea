// src/app/api/prizes/[id]/claim/route.js
// POST → el ganador reclama el premio dentro del plazo y recibe la palabra clave.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { claimPrize } from '@/services/prize.service';

const ERRORS = {
  CLAIM_NOT_FOUND: [404, 'No encontramos este premio a tu nombre.'],
  ALREADY_CLAIMED: [409, 'Ya reclamaste este premio.'],
  CLAIM_EXPIRED: [410, 'El plazo para reclamar venció y el premio pasó al siguiente de la lista.'],
};

export async function POST(_req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }
  const { id } = await params;
  try {
    const { keyword } = await claimPrize(id, session.user.id);
    return Response.json({ ok: true, keyword });
  } catch (e) {
    const [status, message] = ERRORS[e?.message] || [500, 'No se pudo reclamar el premio.'];
    if (status === 500) console.error('POST /api/prizes/[id]/claim error:', e);
    return Response.json({ ok: false, error: e?.message || 'ERROR', message }, { status });
  }
}

// src/app/api/prizes/[id]/unlock/route.js
// POST → solo admin: desbloquea la carga de palabra clave tras demasiados intentos fallidos.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { unlockKeywordAttempts } from '@/services/prize.service';

const ERRORS = {
  CLAIM_NOT_FOUND: [404, 'Premio no encontrado.'],
  NOT_CLAIMED_YET: [409, 'El premio no está en espera de entrega.'],
  NOT_LOCKED: [409, 'Este premio no está bloqueado.'],
};

export async function POST(_req, { params }) {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || '').toUpperCase();
  if (!session?.user?.id || (role !== 'ADMIN' && role !== 'SUPERADMIN')) {
    return Response.json({ ok: false, error: 'No autorizado' }, { status: 403 });
  }
  const { id } = await params;
  try {
    await unlockKeywordAttempts(id);
    return Response.json({ ok: true });
  } catch (e) {
    const [status, message] = ERRORS[e?.message] || [500, 'No se pudo desbloquear.'];
    if (status === 500) console.error('POST /api/prizes/[id]/unlock error:', e);
    return Response.json({ ok: false, error: e?.message || 'ERROR', message }, { status });
  }
}

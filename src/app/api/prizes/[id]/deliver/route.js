// src/app/api/prizes/[id]/deliver/route.js
// POST { keyword } → el organizador carga la palabra del ganador al entregar.
// Si es correcta: entrega confirmada y se libera lo recaudado.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { deliverPrize } from '@/services/prize.service';

const ERRORS = {
  CLAIM_NOT_FOUND: [404, 'Premio no encontrado.'],
  NOT_ORGANIZER: [403, 'Solo el organizador del sorteo puede confirmar la entrega.'],
  ALREADY_DELIVERED: [409, 'Esta entrega ya fue confirmada.'],
  NOT_CLAIMED_YET: [409, 'El ganador todavía no reclamó el premio.'],
  WRONG_KEYWORD: [400, 'La palabra clave no es correcta.'],
  TOO_MANY_ATTEMPTS: [423, 'Demasiados intentos fallidos. Escribinos desde Ayuda para desbloquearlo.'],
};

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const keyword = typeof body?.keyword === 'string' ? body.keyword : '';
  if (!keyword.trim()) {
    return Response.json({ ok: false, error: 'KEYWORD_REQUIRED', message: 'Escribí la palabra clave.' }, { status: 400 });
  }

  const role = String(session.user.role || '').toUpperCase();
  try {
    await deliverPrize(id, {
      actorId: session.user.id,
      isAdmin: role === 'ADMIN' || role === 'SUPERADMIN',
      keyword,
    });
    return Response.json({ ok: true });
  } catch (e) {
    const [status, message] = ERRORS[e?.message] || [500, 'No se pudo confirmar la entrega.'];
    if (status === 500) console.error('POST /api/prizes/[id]/deliver error:', e);
    return Response.json(
      { ok: false, error: e?.message || 'ERROR', message, attemptsLeft: e?.attemptsLeft },
      { status }
    );
  }
}

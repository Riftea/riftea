// src/app/api/referrals/route.js
// GET → link de referido del usuario y lo que lleva ganado.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { referralSummary } from '@/services/referral.service';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }
  try {
    return Response.json({ ok: true, ...(await referralSummary(session.user.id)) });
  } catch (e) {
    console.error('GET /api/referrals error:', e);
    return Response.json({ ok: false, error: 'No se pudo cargar tu link' }, { status: 500 });
  }
}

// src/app/api/cron/draws/route.js
// Ejecuta los sorteos vencidos aunque nadie esté mirando la página,
// y pasa al suplente los premios que no se reclamaron a tiempo.
// Llamalo cada minuto desde un cron (Vercel Cron o cron-job.org) con:
//   Authorization: Bearer <CRON_SECRET>
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { runDueDraws } from '@/services/draw.service';
import { expireOverdueClaims } from '@/services/prize.service';

export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ ok: false, error: 'CRON_SECRET no configurado' }, { status: 503 });
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }

  try {
    const draws = await runDueDraws();
    const claims = await expireOverdueClaims();
    return Response.json({ ok: true, draws, claims });
  } catch (e) {
    console.error('[cron/draws] error:', e);
    return Response.json({ ok: false, error: 'Error interno' }, { status: 500 });
  }
}

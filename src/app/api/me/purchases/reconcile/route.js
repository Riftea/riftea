// POST /api/me/purchases/reconcile → pregunta a MP por mis compras pendientes y acredita las pagadas
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { reconcileUserPending } from "@/services/payment-settle.service";

const lastRun = new Map(); // userId → ms (evita martillar la API de MP)

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });

  const now = Date.now();
  if (now - (lastRun.get(session.user.id) || 0) < 4000) {
    return Response.json({ ok: true, checked: 0, approved: 0, throttled: true });
  }
  lastRun.set(session.user.id, now);

  try {
    const r = await reconcileUserPending(session.user.id);
    return Response.json({ ok: true, ...r });
  } catch (e) {
    console.error("POST /api/me/purchases/reconcile error:", e);
    return Response.json({ ok: false, error: "No se pudo consultar Mercado Pago" }, { status: 502 });
  }
}

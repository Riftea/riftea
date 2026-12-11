// GET /api/promo-codes/check?code= → ¿sirve este código amigo? (no lo consume)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { checkPromo, describePromo } from "@/services/promo.service";

export async function GET(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "Iniciá sesión." }, { status: 401 });
  const code = new URL(req.url).searchParams.get("code");
  const r = await checkPromo(code, session.user.id);
  if (!r.ok) return Response.json({ ok: false, error: r.error }, { status: 400 });
  return Response.json({ ok: true, promo: describePromo(r.promo) });
}

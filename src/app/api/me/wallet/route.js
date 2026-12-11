// GET /api/me/wallet → saldo de referidos y movimientos
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { walletSummary } from "@/services/wallet.service";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });
  return Response.json({ ok: true, ...(await walletSummary(session.user.id)) });
}

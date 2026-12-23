export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST { albumId } → abre el sobre para ese álbum y devuelve las 5 figuritas
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { openPack } from "@/lib/stickers.server";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });
  const id = String((await params)?.id || "");
  const body = await req.json().catch(() => ({}));
  const r = await openPack(session.user.id, id, String(body.albumId || ""));
  if (r.error) return Response.json({ ok: false, error: r.error }, { status: 409 });
  return Response.json(r);
}

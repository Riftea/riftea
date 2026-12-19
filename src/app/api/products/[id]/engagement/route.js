export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST {kind: "READ_COMPLETE" | "PLAYED"} → el lector/juego avisa que el usuario lo terminó de ver o lo jugó.
// Solo cuenta para quien tiene el contenido (comprado o regalado).
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { hasProductAccess, recordEngagement } from "@/lib/reviews.server";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false }, { status: 401 });
  const id = String((await params)?.id || "");
  const body = await req.json().catch(() => ({}));
  const kind = String(body?.kind || "");
  if (!["READ_COMPLETE", "PLAYED"].includes(kind)) return NextResponse.json({ ok: false }, { status: 400 });
  if (!(await hasProductAccess(userId, id))) return NextResponse.json({ ok: false }, { status: 403 });
  await recordEngagement(userId, id, kind);
  return NextResponse.json({ ok: true });
}

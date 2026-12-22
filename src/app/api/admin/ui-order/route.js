export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Orden de las tarjetas del panel de admin del superadmin (lo arma arrastrando).
// GET → { main: [ids], super: [ids] } · PUT { main, super }. Se guarda en settings por usuario.
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

const clean = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === "string" && /^[a-z0-9-]{1,40}$/.test(x)))].slice(0, 60);

async function me() {
  const session = await getServerSession(authOptions);
  return String(session?.user?.role || "").toUpperCase() === "SUPERADMIN" ? session.user.id : null;
}

export async function GET() {
  const id = await me();
  if (!id) return Response.json({ ok: false }, { status: 403 });
  const row = await prisma.setting.findUnique({ where: { key: `admin_cards_order:${id}` } }).catch(() => null);
  let v = {};
  try {
    v = row ? JSON.parse(row.value) : {};
  } catch {}
  return Response.json({ ok: true, main: clean(v.main), super: clean(v.super) });
}

export async function PUT(req) {
  const id = await me();
  if (!id) return Response.json({ ok: false }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const value = JSON.stringify({ main: clean(b.main), super: clean(b.super) });
  const key = `admin_cards_order:${id}`;
  await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  return Response.json({ ok: true });
}

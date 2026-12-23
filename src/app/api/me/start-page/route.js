// Página de inicio elegida por el usuario (Settings: start_page:<userId> = { page, declined: [] })
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isStartPage } from "@/lib/start-page";

export const dynamic = "force-dynamic";

const keyOf = (id) => `start_page:${id}`;

async function read(userId) {
  const row = await prisma.setting.findUnique({ where: { key: keyOf(userId) }, select: { value: true } });
  try {
    const v = JSON.parse(row?.value || "{}");
    return { page: isStartPage(v.page) ? v.page : null, declined: Array.isArray(v.declined) ? v.declined.filter(isStartPage) : [] };
  } catch {
    return { page: null, declined: [] };
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ ok: true, page: null, declined: [] });
  return NextResponse.json({ ok: true, ...(await read(session.user.id)) });
}

// body: { page: "/mis-tickets" | null }  o  { decline: "/mis-tickets" }
export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const cur = await read(session.user.id);
  const next = { ...cur };
  if ("page" in body) {
    if (body.page !== null && !isStartPage(body.page)) return NextResponse.json({ ok: false, error: "Página inválida" }, { status: 400 });
    next.page = body.page;
  }
  if (body.decline && isStartPage(body.decline) && !next.declined.includes(body.decline)) next.declined = [...next.declined, body.decline];
  const value = JSON.stringify(next);
  await prisma.setting.upsert({ where: { key: keyOf(session.user.id) }, update: { value }, create: { key: keyOf(session.user.id), value } });
  return NextResponse.json({ ok: true, ...next });
}

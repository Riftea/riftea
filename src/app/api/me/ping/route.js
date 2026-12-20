export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST → "estoy usando Riftea": registra el día (hora Argentina) y la última vez que entró.
// El navegador lo manda como mucho cada 30 minutos.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

const arDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

export async function POST() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false }, { status: 401 });
  const now = new Date();
  const day = new Date(`${arDay()}T00:00:00.000Z`);
  try {
    await prisma.$transaction([
      prisma.userActivity.upsert({
        where: { userId_day: { userId, day } },
        create: { userId, day },
        update: { lastAt: now, hits: { increment: 1 } },
      }),
      prisma.user.update({ where: { id: userId }, data: { lastSeenAt: now } }),
    ]);
  } catch {}
  return NextResponse.json({ ok: true });
}

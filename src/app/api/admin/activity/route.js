export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET → actividad de usuarios (solo superadmin): activos hoy/7/30 días, nuevos, por día y últimos que entraron.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

const TZ = "America/Argentina/Buenos_Aires";
const arDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const dayDate = (s) => new Date(`${s}T00:00:00.000Z`);

export async function GET() {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") {
    return NextResponse.json({ ok: false }, { status: 403 });
  }
  const today = dayDate(arDay());
  const back = (n) => new Date(today.getTime() - n * 86400000);

  const distinct = (from) =>
    prisma.userActivity.findMany({ where: { day: { gte: from } }, distinct: ["userId"], select: { userId: true } }).then((r) => r.length);
  // Usuarios nuevos: se registran en hora Argentina (UTC-3) → el día empieza a las 03:00 UTC
  const since = (n) => new Date(back(n).getTime() + 3 * 3600000);

  const [activeToday, active7, active30, newToday, new7, new30, totalUsers, byDay, newUsers, recent] = await Promise.all([
    distinct(today),
    distinct(back(6)),
    distinct(back(29)),
    prisma.user.count({ where: { createdAt: { gte: since(0) } } }),
    prisma.user.count({ where: { createdAt: { gte: since(6) } } }),
    prisma.user.count({ where: { createdAt: { gte: since(29) } } }),
    prisma.user.count(),
    prisma.userActivity.groupBy({ by: ["day"], where: { day: { gte: back(13) } }, _count: { _all: true } }),
    prisma.user.findMany({ where: { createdAt: { gte: since(13) } }, select: { createdAt: true } }),
    prisma.user.findMany({
      where: { lastSeenAt: { not: null } },
      orderBy: { lastSeenAt: "desc" },
      take: 60,
      select: { id: true, name: true, email: true, image: true, role: true, lastSeenAt: true, createdAt: true, _count: { select: { activity: true } } },
    }),
  ]);

  const series = [];
  for (let i = 13; i >= 0; i--) {
    const d = back(i);
    const key = d.toISOString().slice(0, 10);
    const act = byDay.find((r) => r.day.toISOString().slice(0, 10) === key)?._count._all || 0;
    const nu = newUsers.filter((u) => arDay(u.createdAt) === key).length;
    series.push({ day: key, active: act, new: nu });
  }

  return NextResponse.json({
    ok: true,
    totals: { activeToday, active7, active30, newToday, new7, new30, totalUsers },
    series,
    recent: recent.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      image: u.image,
      role: u.role,
      lastSeenAt: u.lastSeenAt,
      createdAt: u.createdAt,
      daysActive: u._count.activity,
    })),
  });
}

// POST /api/push/subscribe { subscription }  → guarda este celu/navegador para recibir avisos
// DELETE /api/push/subscribe { endpoint }    → lo da de baja
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

const MAX_PER_USER = 10;

function validEndpoint(u) {
  try {
    const url = new URL(String(u || ""));
    return url.protocol === "https:" && String(u).length <= 1000;
  } catch {
    return false;
  }
}

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Iniciá sesión" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const sub = body?.subscription || {};
  const p256dh = String(sub?.keys?.p256dh || "");
  const auth = String(sub?.keys?.auth || "");
  if (!validEndpoint(sub.endpoint) || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    return NextResponse.json({ error: "Suscripción inválida" }, { status: 400 });
  }
  const userAgent = String(req.headers.get("user-agent") || "").slice(0, 200);

  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    update: { userId, p256dh, auth, userAgent },
    create: { userId, endpoint: sub.endpoint, p256dh, auth, userAgent },
  });

  // Tope de dispositivos por usuario: se quedan los más nuevos
  const all = await prisma.pushSubscription.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (all.length > MAX_PER_USER) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: all.slice(MAX_PER_USER).map((x) => x.id) } } });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Iniciá sesión" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  await prisma.pushSubscription.deleteMany({ where: { endpoint: String(body?.endpoint || ""), userId } });
  return NextResponse.json({ ok: true });
}

// GET → { following, followers }   POST → seguir   DELETE → dejar de seguir
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

async function state(organizerId, userId) {
  const [followers, mine] = await Promise.all([
    prisma.follow.count({ where: { organizerId } }),
    userId ? prisma.follow.findUnique({ where: { followerId_organizerId: { followerId: userId, organizerId } }, select: { id: true } }) : null,
  ]);
  return { following: !!mine, followers };
}

export async function GET(_req, { params }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  return Response.json({ ok: true, ...(await state(id, session?.user?.id)) });
}

export async function POST(_req, { params }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "Iniciá sesión para seguir." }, { status: 401 });
  if (session.user.id === id) return Response.json({ ok: false, error: "No podés seguirte a vos mismo." }, { status: 400 });
  const organizer = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!organizer) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  await prisma.follow.upsert({
    where: { followerId_organizerId: { followerId: session.user.id, organizerId: id } },
    create: { followerId: session.user.id, organizerId: id },
    update: {},
  });
  return Response.json({ ok: true, ...(await state(id, session.user.id)) });
}

export async function DELETE(_req, { params }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: "Iniciá sesión." }, { status: 401 });
  await prisma.follow.deleteMany({ where: { followerId: session.user.id, organizerId: id } });
  return Response.json({ ok: true, ...(await state(id, session.user.id)) });
}

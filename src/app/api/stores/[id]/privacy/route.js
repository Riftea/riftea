export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// PATCH /api/stores/:id/privacy { private: boolean } → perfil privado (solo por link) o público.
// Solo el dueño del perfil o el superadmin.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  const me = session?.user;
  if (!me?.id) return NextResponse.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });

  const id = String((await params)?.id || "");
  const isSuper = String(me.role || "").toUpperCase() === "SUPERADMIN";
  if (me.id !== id && !isSuper) return NextResponse.json({ ok: false, error: "Solo el dueño del perfil" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  if (typeof body?.private !== "boolean") return NextResponse.json({ ok: false, error: "Falta indicar si es privado" }, { status: 400 });

  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) return NextResponse.json({ ok: false, error: "Perfil no encontrado" }, { status: 404 });

  await prisma.user.update({ where: { id }, data: { storePrivate: body.private } });
  if (me.id !== id) {
    await prisma.auditLog
      .create({ data: { action: "store_privacy_admin_edit", userId: me.id, targetType: "user", targetId: id, newValues: { storePrivate: body.private } } })
      .catch(() => {});
  }
  return NextResponse.json({ ok: true, storePrivate: body.private });
}

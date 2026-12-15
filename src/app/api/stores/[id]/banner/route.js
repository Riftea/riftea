export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// PATCH /api/stores/:id/banner { url | null } → cambia la portada del perfil.
// Solo el dueño del perfil o el superadmin. La imagen tiene que ser una subida por Riftea.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isRifteaPublicImage } from "@/lib/product-catalog";

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  const me = session?.user;
  if (!me?.id) return NextResponse.json({ ok: false, error: "Iniciá sesión" }, { status: 401 });

  const id = String((await params)?.id || "");
  const isSuper = String(me.role || "").toUpperCase() === "SUPERADMIN";
  if (me.id !== id && !isSuper) return NextResponse.json({ ok: false, error: "Solo el dueño del perfil" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const url = body?.url == null || body.url === "" ? null : String(body.url);
  if (url && !isRifteaPublicImage(url)) {
    return NextResponse.json({ ok: false, error: "Imagen inválida: volvé a subirla." }, { status: 400 });
  }
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) return NextResponse.json({ ok: false, error: "Perfil no encontrado" }, { status: 404 });

  await prisma.user.update({ where: { id }, data: { bannerUrl: url } });
  if (me.id !== id) {
    await prisma.auditLog
      .create({ data: { action: "store_banner_admin_edit", userId: me.id, targetType: "user", targetId: id, newValues: { bannerUrl: url } } })
      .catch(() => {});
  }
  return NextResponse.json({ ok: true, bannerUrl: url });
}

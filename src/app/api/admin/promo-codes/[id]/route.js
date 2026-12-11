// PATCH { active } → activar / pausar un código (solo superadmin)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  try {
    const item = await prisma.promoCode.update({ where: { id }, data: { active: !!b.active } });
    return Response.json({ ok: true, item });
  } catch {
    return Response.json({ ok: false, error: "Código no encontrado" }, { status: 404 });
  }
}

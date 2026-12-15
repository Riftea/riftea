// PATCH { status?: "RESOLVED" | "OPEN", priority?: "BAJA"|"NORMAL"|"ALTA"|"URGENTE" } → admin y superadmin
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  if (!session?.user?.id || !["ADMIN", "SUPERADMIN"].includes(role)) {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  // Solo cambiar la prioridad (la clasifica el admin, nunca el usuario)
  if (body?.priority !== undefined && body?.status === undefined) {
    const PRIOS = ["BAJA", "NORMAL", "ALTA", "URGENTE"];
    const priority = String(body.priority || "").toUpperCase();
    if (!PRIOS.includes(priority)) return Response.json({ ok: false, error: "Prioridad inválida" }, { status: 400 });
    try {
      await prisma.report.update({ where: { id }, data: { priority } });
      return Response.json({ ok: true });
    } catch {
      return Response.json({ ok: false, error: "Mensaje no encontrado" }, { status: 404 });
    }
  }
  const resolved = body?.status !== "OPEN";
  try {
    await prisma.report.update({
      where: { id },
      data: resolved
        ? { status: "RESOLVED", resolvedAt: new Date(), resolvedById: session.user.id }
        : { status: "OPEN", resolvedAt: null, resolvedById: null },
    });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, error: "Denuncia no encontrada" }, { status: 404 });
  }
}

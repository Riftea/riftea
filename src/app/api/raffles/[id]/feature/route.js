// POST { featured } → destacar este sorteo en el inicio (solo superadmin; queda uno solo)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const on = b?.featured !== false;
  try {
    await prisma.$transaction(async (tx) => {
      if (on) await tx.raffle.updateMany({ where: { featured: true, NOT: { id } }, data: { featured: false } });
      await tx.raffle.update({ where: { id }, data: { featured: on } });
    });
    return Response.json({ ok: true, featured: on });
  } catch {
    return Response.json({ ok: false, error: "Sorteo no encontrado" }, { status: 404 });
  }
}

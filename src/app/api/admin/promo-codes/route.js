// GET → lista de códigos · POST → crear código (solo superadmin)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { normalizeCode } from "@/services/promo.service";
import { TICKET_PRICE } from "@/lib/ticket.server";

async function requireSuper() {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  return role === "SUPERADMIN" ? session : null;
}

export async function GET() {
  if (!(await requireSuper())) return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  const items = await prisma.promoCode.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return Response.json({ ok: true, ticketPrice: TICKET_PRICE, items });
}

export async function POST(req) {
  const session = await requireSuper();
  if (!session) return Response.json({ ok: false, error: "No autorizado" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const code = normalizeCode(b.code);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) {
    return Response.json({ ok: false, error: "El código: 3 a 30 letras, números, - o _." }, { status: 400 });
  }
  const pot = Math.trunc(Number(b.potPerTicket));
  if (!Number.isInteger(pot) || pot < 1 || pot > TICKET_PRICE) {
    return Response.json({ ok: false, error: `El aporte al premio tiene que estar entre 1 y ${TICKET_PRICE}.` }, { status: 400 });
  }
  const maxUses = b.maxUses === "" || b.maxUses == null ? null : Math.trunc(Number(b.maxUses));
  const maxPerUser = Math.max(0, Math.trunc(Number(b.maxPerUser ?? 1)) || 0);
  const expiresAt = b.expiresAt ? new Date(b.expiresAt) : null;
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
    return Response.json({ ok: false, error: "Usos máximos inválidos." }, { status: 400 });
  }
  if (expiresAt && isNaN(expiresAt.getTime())) {
    return Response.json({ ok: false, error: "Fecha de vencimiento inválida." }, { status: 400 });
  }
  try {
    const item = await prisma.promoCode.create({
      data: {
        code,
        description: b.description ? String(b.description).slice(0, 200) : null,
        potPerTicket: pot,
        maxUses,
        maxPerUser,
        expiresAt,
        createdById: session.user.id,
      },
    });
    return Response.json({ ok: true, item });
  } catch (e) {
    if (e?.code === "P2002") return Response.json({ ok: false, error: "Ese código ya existe." }, { status: 409 });
    throw e;
  }
}

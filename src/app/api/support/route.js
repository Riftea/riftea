// POST { subject, category, message, email? } → mensaje al soporte
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { createReport } from "@/services/report.service";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const body = await req.json().catch(() => ({}));
  const email = session?.user?.email || String(body?.email || "").trim();
  if (!session?.user?.id && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ ok: false, error: "Dejanos un email para responderte." }, { status: 400 });
  }
  // Límite anti-spam: 3 por hora por persona/email y 30 por hora entre todos los anónimos
  const hourAgo = new Date(Date.now() - 3600 * 1000);
  const mine = await prisma.report.count({
    where: {
      kind: "SUPPORT",
      createdAt: { gte: hourAgo },
      ...(session?.user?.id ? { userId: session.user.id } : { contactEmail: email }),
    },
  });
  if (mine >= 3) {
    return Response.json({ ok: false, error: "Ya nos escribiste varias veces. Te respondemos pronto." }, { status: 429 });
  }

  // Como en Mercado Libre: una consulta a la vez (hasta que la respondamos) y 1 por día
  const who = session?.user?.id ? { userId: session.user.id } : { contactEmail: email };
  const open = await prisma.report.findFirst({
    where: { kind: "SUPPORT", status: "OPEN", ...who },
    select: { id: true },
  });
  if (open) {
    return Response.json(
      { ok: false, code: "SUPPORT_OPEN", error: "Ya tenés una consulta abierta. Esperá nuestra respuesta antes de mandar otra." },
      { status: 429 }
    );
  }
  const today = await prisma.report.count({
    where: { kind: "SUPPORT", createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) }, ...who },
  });
  if (today >= 1) {
    return Response.json(
      { ok: false, code: "SUPPORT_DAILY", error: "Podés mandar 1 consulta por día. Probá de nuevo mañana." },
      { status: 429 }
    );
  }
  if (!session?.user?.id) {
    const anon = await prisma.report.count({
      where: { kind: "SUPPORT", userId: null, createdAt: { gte: hourAgo } },
    });
    if (anon >= 30) {
      return Response.json({ ok: false, error: "Hay muchos mensajes ahora. Entrá con tu cuenta o probá en un rato." }, { status: 429 });
    }
  }

  try {
    await createReport({
      kind: "SUPPORT",
      category: body?.category,
      subject: body?.subject,
      message: body?.message,
      userId: session?.user?.id || null,
      contactEmail: email,
    });
    return Response.json({ ok: true });
  } catch (e) {
    if (e?.message === "MESSAGE_TOO_SHORT") {
      return Response.json({ ok: false, error: "El mensaje es muy corto." }, { status: 400 });
    }
    console.error("POST /api/support error:", e);
    return Response.json({ ok: false, error: "No se pudo enviar el mensaje." }, { status: 500 });
  }
}

// POST { subject, category, message, email? } → mensaje al soporte
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { createReport } from "@/services/report.service";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const body = await req.json().catch(() => ({}));
  const email = session?.user?.email || String(body?.email || "").trim();
  if (!session?.user?.id && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ ok: false, error: "Dejanos un email para responderte." }, { status: 400 });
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

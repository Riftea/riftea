export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET → el código actual del contenido · PUT { code } → lo cambia ("" lo saca). Solo superadmin.
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { getUnlockCode, setUnlockCode, normCode } from "@/lib/unlock-code.server";

async function guard(params) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return { err: Response.json({ ok: false, error: "Solo el superadmin" }, { status: 403 }) };
  const id = String((await params)?.id || "");
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, type: true } });
  if (!product || product.type === "TICKET") return { err: Response.json({ ok: false, error: "No encontrado" }, { status: 404 }) };
  return { session, product };
}

export async function GET(_req, { params }) {
  const g = await guard(params);
  if (g.err) return g.err;
  return Response.json({ ok: true, code: await getUnlockCode(g.product.id) });
}

export async function PUT(req, { params }) {
  const g = await guard(params);
  if (g.err) return g.err;
  const body = await req.json().catch(() => ({}));
  const c = normCode(body.code);
  if (c && c.length < 3) return Response.json({ ok: false, error: "Poné al menos 3 letras o números" }, { status: 400 });
  const code = await setUnlockCode(g.product.id, c);
  await prisma.auditLog
    .create({ data: { action: "unlock_code_set", userId: g.session.user.id, targetType: "product", targetId: g.product.id, newValues: { hasCode: !!code } } })
    .catch(() => {});
  return Response.json({ ok: true, code });
}

// GET /api/admin/products/:id/access → el superadmin abre cualquier contenido sin comprarlo
// (para revisar en cualquier momento cómo funciona y cómo se ve). Links firmados de 15 minutos.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { signedUrl, downloadName } from "@/lib/private-storage";

export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (String(session.user.role || "").toUpperCase() !== "SUPERADMIN") {
    return NextResponse.json({ error: "Solo el superadmin" }, { status: 403 });
  }
  const id = String((await params)?.id || "");
  const p = await prisma.product.findUnique({
    where: { id },
    select: { id: true, title: true, type: true, filePath: true, bonusFilePath: true, externalUrl: true },
  });
  if (!p) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const fileUrl = p.filePath
    ? await signedUrl(p.filePath, 900, { name: downloadName(p.title, p.filePath) }).catch(() => null)
    : null;
  const bonusUrl = p.bonusFilePath
    ? await signedUrl(p.bonusFilePath, 900, { name: downloadName(`${p.title} - Bonus`, p.bonusFilePath) }).catch(() => null)
    : null;

  await prisma.auditLog
    .create({ data: { action: "superadmin_content_access", userId: session.user.id, targetType: "product", targetId: p.id } })
    .catch(() => {});

  return NextResponse.json({
    ok: true,
    fileUrl,
    bonusUrl,
    externalUrl: p.externalUrl || null,
    readable: /\.pdf$/i.test(p.filePath || ""),
    playable: String(p.type || "").toUpperCase() === "GAME" && /\.html?$/i.test(p.filePath || ""),
  });
}

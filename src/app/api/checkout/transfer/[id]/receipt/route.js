export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST (multipart, campo "file") → el comprador adjunta la captura de su transferencia (opcional).
// Se re-codifica con sharp (valida que sea imagen y le saca los metadatos) y se guarda privada.
import crypto from "node:crypto";
import sharp from "sharp";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { uploadPrivate } from "@/lib/private-storage";
import { isTransfer, notifySuperadmins } from "@/services/transfer.service";
import { RECEIPT_ACTION, MAX_RECEIPTS, receiptsFor } from "@/services/transfer-receipt.service";

const MAX_IN = 4_000_000;

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false }, { status: 401 });
  const id = String((await params)?.id || "");
  const p = await prisma.purchase.findUnique({ where: { id }, select: { id: true, userId: true, status: true, paymentMethod: true, paymentId: true } });
  if (!p || p.userId !== session.user.id || !isTransfer(p)) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  if (!["pending", "expired"].includes(p.status)) return Response.json({ ok: false, error: "Este pedido ya está cerrado" }, { status: 409 });

  const prev = await receiptsFor(id);
  if (prev.length >= MAX_RECEIPTS) return Response.json({ ok: false, error: `Ya subiste ${MAX_RECEIPTS} comprobantes` }, { status: 429 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file.arrayBuffer !== "function") return Response.json({ ok: false, error: "Falta la imagen" }, { status: 400 });
  if (file.size > MAX_IN) return Response.json({ ok: false, error: "La imagen pesa demasiado (máx. 4 MB)" }, { status: 413 });

  let out;
  try {
    out = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 1600, height: 2800, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return Response.json({ ok: false, error: "Eso no parece una imagen" }, { status: 400 });
  }

  const path = `receipts/${id}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}.webp`;
  try {
    await uploadPrivate(path, out, "image/webp");
  } catch (e) {
    console.error("[receipt] upload:", e?.message || e);
    return Response.json({ ok: false, error: "No se pudo guardar. Probá de nuevo." }, { status: 500 });
  }
  await prisma.auditLog.create({
    data: { action: RECEIPT_ACTION, userId: session.user.id, targetType: "purchase", targetId: id, newValues: { path } },
  });
  if (prev.length === 0) {
    await notifySuperadmins({
      title: "📎 Comprobante de transferencia",
      message: `El pedido ${id.slice(-6).toUpperCase()} adjuntó su comprobante. Confirmá solo si ves la plata en tu cuenta.`,
      actionUrl: "/admin/pagos",
    }).catch(() => {});
  }
  return Response.json({ ok: true, count: prev.length + 1 });
}

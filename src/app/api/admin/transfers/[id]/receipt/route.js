export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET ?n=0 → la imagen del comprobante n de un pedido (solo superadmin)
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { readPrivateFile } from "@/lib/private-storage";
import { receiptsFor } from "@/services/transfer-receipt.service";

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions);
  if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") return new Response("No autorizado", { status: 403 });
  const id = String((await params)?.id || "");
  const n = Math.max(0, parseInt(new URL(req.url).searchParams.get("n") || "0", 10) || 0);
  const list = await receiptsFor(id);
  const r = list[n];
  if (!r || !String(r.path).startsWith(`receipts/${id}/`)) return new Response("No encontrado", { status: 404 });
  const buf = await readPrivateFile(r.path, 5_000_000);
  if (!buf) return new Response("No encontrado", { status: 404 });
  return new Response(buf, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

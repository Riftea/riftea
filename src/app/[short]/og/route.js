export const runtime = "nodejs";
// Imagen de la tarjeta de un atajo (ej. el flyer), en JPEG para que WhatsApp la muestre siempre
import sharp from "sharp";
import { getMeta } from "@/lib/short-links.server";

export async function GET(req, { params }) {
  const { short } = await params;
  const meta = await getMeta(short);
  if (!meta) return new Response("No encontrado", { status: 404 });
  const src = meta.image.startsWith("/") ? new URL(meta.image, req.url).toString() : meta.image;
  const r = await fetch(src).catch(() => null);
  if (!r?.ok) return new Response("Sin imagen", { status: 404 });
  const buf = Buffer.from(await r.arrayBuffer());
  const jpg = await sharp(buf).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
  return new Response(jpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=86400" } });
}

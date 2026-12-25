export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET /api/short?path=/marketplace/<id> → { url } con el link corto de esa página
import { shortFor } from "@/lib/short-links.server";

export async function GET(req) {
  const u = new URL(req.url);
  const p = u.searchParams.get("path") || "";
  const s = await shortFor(p).catch(() => null);
  if (!s) return Response.json({ ok: false }, { status: 404 });
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || u.origin;
  return Response.json({ ok: true, path: s, url: `${origin}${s}` }, { headers: { "Cache-Control": "no-store" } });
}

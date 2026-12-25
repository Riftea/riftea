export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Nombre corto de una página (solo superadmin): GET ?path=  ·  PUT { path, slug } (slug vacío = sacarlo)
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { getMeta, getNamed, setMeta, setNamed } from "@/lib/short-links.server";

async function isSuper() {
  const s = await getServerSession(authOptions);
  return String(s?.user?.role || "").toUpperCase() === "SUPERADMIN";
}

export async function GET(req) {
  if (!(await isSuper())) return Response.json({ ok: false }, { status: 403 });
  const p = new URL(req.url).searchParams.get("path") || "";
  const slug = await getNamed(p);
  return Response.json({ ok: true, slug, meta: slug ? await getMeta(slug) : null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req) {
  if (!(await isSuper())) return Response.json({ ok: false, error: "Solo superadmin" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const r = await setNamed(String(body.path || ""), body.slug);
  if (!r.ok) return Response.json(r, { status: 400 });
  let meta = null;
  if (r.slug && body.meta !== undefined) {
    try {
      meta = await setMeta(r.slug, body.meta);
    } catch (e) {
      return Response.json({ ok: false, error: e.message }, { status: 400 });
    }
  } else if (r.slug) meta = await getMeta(r.slug);
  return Response.json({ ...r, meta });
}

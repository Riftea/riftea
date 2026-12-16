// GET /api/video/resolve?url=… → convierte un link corto (vm.tiktok.com, fb.watch, facebook.com/share/…)
// en el link completo del video, siguiendo las redirecciones. Solo para esos dominios.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isResolvableShortlink, parseVideoUrl } from "@/lib/video-embed";

const ALLOWED = /^(www\.|m\.|vm\.|vt\.)?(tiktok\.com|facebook\.com|fb\.watch)$/i;

export async function GET(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Iniciá sesión" }, { status: 401 });

  const raw = new URL(req.url).searchParams.get("url") || "";
  if (!isResolvableShortlink(raw)) return NextResponse.json({ error: "Link no válido" }, { status: 400 });

  let current = raw;
  try {
    for (let i = 0; i < 5; i++) {
      const r = await fetch(current, {
        method: "GET",
        redirect: "manual",
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36" },
        signal: AbortSignal.timeout(6000),
      });
      const loc = r.headers.get("location");
      if (!loc || r.status < 300 || r.status >= 400) break;
      const next = new URL(loc, current);
      if (next.protocol !== "https:" || !ALLOWED.test(next.hostname)) break;
      current = next.toString();
      const v = parseVideoUrl(current);
      if (v && !v.error) return NextResponse.json({ ok: true, url: current });
    }
  } catch {
    /* sin conexión o tardó demasiado */
  }
  const v = parseVideoUrl(current);
  if (v && !v.error) return NextResponse.json({ ok: true, url: current });
  return NextResponse.json({ error: "No pudimos abrir ese link corto. Copiá el link completo del video." }, { status: 422 });
}

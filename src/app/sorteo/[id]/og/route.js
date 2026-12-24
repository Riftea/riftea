/* eslint-disable @next/next/no-img-element -- es JSX para next/og, no una página */
// Imagen de 1200x630 que muestran WhatsApp, Facebook, X... al compartir un sorteo.
// Mucha foto del premio y poco texto: qué es, cuánto vale y riftea.com.
// Ruta común (no opengraph-image) para que la URL sea fija y el botón Compartir la "precaliente".
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { getRaffleShareData, money } from "@/lib/raffle-share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FONTS = join(process.cwd(), "src/assets/fonts");
const size = { width: 1200, height: 630 };
const PW = 760; // foto del premio
const PH = 630;

async function loadBuffer(src) {
  if (!src) return null;
  try {
    if (/^https?:\/\//i.test(src)) {
      const res = await fetch(src, { cache: "no-store" });
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    }
    return await readFile(join(process.cwd(), "public", src.replace(/^\/+/, "")));
  } catch {
    return null;
  }
}

const toDataUrl = (buf, mime = "image/png") => `data:${mime};base64,${buf.toString("base64")}`;

// Foto entera (sin recortar) sobre una versión desenfocada de sí misma
async function photoCard(buf) {
  const back = await sharp(buf).resize(PW, PH, { fit: "cover" }).blur(22).modulate({ brightness: 0.95 }).toBuffer();
  const front = await sharp(buf).resize(PW - 60, PH - 60, { fit: "inside" }).png().toBuffer();
  const png = await sharp(back).composite([{ input: front, gravity: "center" }]).png().toBuffer();
  return toDataUrl(png);
}

export async function GET(req, ctx) {
  try {
    return await render(req, ctx);
  } catch (e) {
    if (new URL(req.url).searchParams.get("debug") === "1") {
      return new Response(`OG error: ${String(e?.stack || e?.message || e).slice(0, 1500)}`, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    console.error("[og sorteo] fallo:", e?.message || e);
    try {
      const { id } = await ctx.params;
      const r = await getRaffleShareData(id);
      const raw = r ? await loadBuffer(r.imageUrl) : null;
      if (raw) {
        const jpg = await sharp(raw).resize(1200, 630, { fit: "contain", background: "#ffffff" }).jpeg({ quality: 84 }).toBuffer();
        return new Response(jpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=600" } });
      }
    } catch {}
    return Response.redirect(new URL("/icon-512.png", req.url), 302);
  }
}

// Archivos del sitio: primero del disco; si el deploy no los incluyó, desde la web pública del propio sitio
async function asset(req, diskPath, publicPath) {
  try {
    return await readFile(diskPath);
  } catch {}
  try {
    const r = await fetch(new URL(publicPath, req.url), { cache: "force-cache" });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
  } catch {}
  return null;
}

async function render(req, { params }) {
  const { id } = await params;
  const [r, bold, iconSvg] = await Promise.all([
    getRaffleShareData(id),
    asset(req, join(FONTS, "Geist-Bold.ttf"), "/fonts/Geist-Bold.ttf"),
    asset(req, join(process.cwd(), "public/brand/riftea-icon.svg"), "/brand/riftea-icon.svg"),
  ]);
  const icon = iconSvg ? toDataUrl(iconSvg, "image/svg+xml") : null;
  const raw = r ? await loadBuffer(r.imageUrl) : null;
  let photo = null;
  if (raw) {
    try {
      photo = await photoCard(raw);
    } catch {}
  }
  const title = r?.title || "Sorteo en Riftea";
  const titleSize = title.length > 40 ? 44 : title.length > 24 ? 52 : 62;

  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffffff", fontFamily: "Geist", color: "#18181b" }}>
        {/* Foto del premio: lo que más se ve */}
        <div style={{ display: "flex", width: PW, height: PH, alignItems: "center", justifyContent: "center", background: "#f4f4f5" }}>
          {photo ? <img alt="" src={photo} width={PW} height={PH} /> : icon ? <img alt="" src={icon} width={220} height={220} /> : null}
        </div>
        {/* Texto corto */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: 1200 - PW,
            height: PH,
            padding: "48px 40px",
            background: "linear-gradient(160deg, #f97316 0%, #ea580c 100%)",
            color: "#ffffff",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignSelf: "flex-start", padding: "8px 20px", borderRadius: 999, background: "rgba(0,0,0,0.22)", fontSize: 26, fontWeight: 700, letterSpacing: 3 }}>
              {r?.finished ? "SORTEO TERMINADO" : "SORTEO"}
            </div>
            <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.05 }}>{title}</div>
            {r?.prizeValue ? <div style={{ display: "flex", fontSize: 30, opacity: 0.95 }}>Vale {money(r.prizeValue)}</div> : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <div style={{ display: "flex", alignSelf: "flex-start", padding: "14px 28px", borderRadius: 999, background: "#ffffff", color: "#c2410c", fontSize: 32, fontWeight: 700 }}>
              {r?.finished ? "Ver ganador →" : "Participá →"}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {icon ? (
                <div style={{ display: "flex", width: 48, height: 48, borderRadius: 12, background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
                  <img alt="" src={icon} width={38} height={38} />
                </div>
              ) : null}
              <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>riftea.com</div>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size, ...(bold ? { fonts: [{ name: "Geist", data: bold, weight: 700, style: "normal" }] } : {}) }
  );
  const jpg = await sharp(Buffer.from(await img.arrayBuffer())).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(jpg, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" },
  });
}

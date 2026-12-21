/* eslint-disable @next/next/no-img-element -- es JSX para next/og, no una página */
// Imagen de 1200x630 que muestran WhatsApp, Facebook, X... al compartir un contenido:
// la tapa grande en vertical, el título, el precio y un "tocá para verlo".
// (Las redes muestran esta tarjeta en horizontal: si fuera vertical la recortan.)
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { getProductShareData, money } from "@/lib/product-share";

// Es una ruta común (no opengraph-image) para que la URL sea fija: el botón Compartir la "precalienta"
// y WhatsApp la encuentra ya generada en la caché (si tarda, WhatsApp manda el link sin imagen).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FONTS = join(process.cwd(), "src/assets/fonts");
const size = { width: 1200, height: 630 }; // tarjeta horizontal que muestran las redes
const CW = 405; // tapa vertical 3:4
const CH = 540;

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

// Tapa: entera (sin recortar) sobre una versión desenfocada de sí misma, para que llene el rectángulo
async function coverCard(buf) {
  const back = await sharp(buf).resize(CW, CH, { fit: "cover" }).blur(18).modulate({ brightness: 0.9 }).toBuffer();
  const front = await sharp(buf).resize(CW, CH, { fit: "inside" }).png().toBuffer();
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
    // Que nunca quede sin imagen: si algo falla, la tapa sola (o el logo)
    console.error("[og] fallo:", e?.message || e);
    try {
      const { id } = await ctx.params;
      const p = await getProductShareData(id);
      const raw = p ? await loadBuffer(p.coverUrl) : null;
      if (raw) {
        const jpg = await sharp(raw).resize(1200, 630, { fit: "contain", background: "#ffffff" }).jpeg({ quality: 84 }).toBuffer();
        return new Response(jpg, {
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "public, max-age=300, s-maxage=600",
            // Diagnóstico: el motivo del fallo (sin datos sensibles) para poder arreglarlo
            "X-OG-Fallback": String(e?.message || e).replace(/[^\x20-\x7e]/g, "?").slice(0, 200),
          },
        });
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
  const [p, bold, regular, iconSvg] = await Promise.all([
    getProductShareData(id),
    asset(req, join(FONTS, "Geist-Bold.ttf"), "/fonts/Geist-Bold.ttf"),
    asset(req, join(FONTS, "Geist-Regular.ttf"), "/fonts/Geist-Regular.ttf"),
    asset(req, join(process.cwd(), "public/brand/riftea-icon.svg"), "/brand/riftea-icon.svg"),
  ]);
  const icon = iconSvg ? toDataUrl(iconSvg, "image/svg+xml") : null;
  const raw = p ? await loadBuffer(p.coverUrl) : null;
  let cover = null;
  if (raw) {
    try {
      cover = await coverCard(raw);
    } catch {}
  }

  const title = p?.title || "Contenido digital";
  const titleSize = title.length > 60 ? 42 : title.length > 36 ? 50 : 60;

  const img = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "#ffffff",
          fontFamily: "Geist",
          color: "#18181b",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 48, padding: "45px 56px", width: "100%", position: "relative" }}>
          {/* Tapa en vertical */}
          <div
            style={{
              display: "flex",
              width: CW,
              height: CH,
              borderRadius: 22,
              overflow: "hidden",
              background: "#ffffff",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 24px 50px rgba(0,0,0,0.28)",
              border: "1px solid #e4e4e7",
            }}
          >
            {cover ? (
              <img alt="" src={cover} width={CW} height={CH} />
            ) : icon ? (
              <img alt="" src={icon} width={200} height={200} />
            ) : null}
          </div>

          {/* Datos */}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, height: CH, justifyContent: "space-between" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div
                style={{
                  display: "flex",
                  alignSelf: "flex-start",
                  padding: "8px 20px",
                  borderRadius: 999,
                  background: "#ffedd5",
                  color: "#c2410c",
                  fontSize: 24,
                  fontWeight: 700,
                  letterSpacing: 2,
                }}
              >
                {(p?.kind || "Contenido").toUpperCase()}
              </div>
              <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.05 }}>
                {title}
              </div>
              {p?.seller ? <div style={{ display: "flex", fontSize: 26, color: "#71717a" }}>de {p.seller}</div> : null}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {p ? (
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <div
                    style={{
                      display: "flex",
                      padding: "6px 22px",
                      borderRadius: 18,
                      background: "#facc15",
                      color: "#1c1917",
                      fontSize: 52,
                      fontWeight: 700,
                    }}
                  >
                    {p.price > 0 ? money(p.price) : "GRATIS"}
                  </div>
                  {false && p.tickets > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", fontSize: 22, lineHeight: 1.2, color: "#71717a" }}>
                      <span style={{ fontWeight: 700, color: "#7c3aed" }}>+ {p.tickets} ticket{p.tickets > 1 ? "s" : ""}</span>
                      <span>para sorteos</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div
                  style={{
                    display: "flex",
                    padding: "14px 30px",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #f97316 0%, #db2777 100%)",
                    color: "#ffffff",
                    fontSize: 30,
                    fontWeight: 700,
                  }}
                >
                  Tocá para verlo →
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {icon ? (
                    <div style={{ display: "flex", width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                      <img alt="" src={icon} width={44} height={44} />
                    </div>
                  ) : null}
                  <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>riftea.com</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      // Sin fuentes propias, next/og usa la suya (pasar una lista vacía rompe la imagen)
      ...(bold || regular
        ? {
            fonts: [
              bold && { name: "Geist", data: bold, weight: 700, style: "normal" },
              regular && { name: "Geist", data: regular, weight: 400, style: "normal" },
            ].filter(Boolean),
          }
        : {}),
    }
  );
  const jpg = await sharp(Buffer.from(await img.arrayBuffer())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return new Response(jpg, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
  });
}

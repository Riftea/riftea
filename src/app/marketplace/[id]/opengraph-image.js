// Imagen de 1200x630 que muestran WhatsApp, Facebook, X... al compartir un contenido:
// la tapa grande en vertical, el título, el precio y un "tocá para verlo".
// (Las redes muestran esta tarjeta en horizontal: si fuera vertical la recortan.)
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { getProductShareData, money } from "@/lib/product-share";

export const runtime = "nodejs";
export const revalidate = 300;
export const alt = "Contenido en Riftea";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

const FONTS = join(process.cwd(), "src/assets/fonts");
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

// Fondo: la misma tapa, grande, desenfocada y oscurecida
async function backdrop(buf) {
  const jpg = await sharp(buf)
    .resize(1200, 630, { fit: "cover" })
    .blur(40)
    .modulate({ brightness: 0.6, saturation: 1.3 })
    .jpeg({ quality: 70 })
    .toBuffer();
  return toDataUrl(jpg, "image/jpeg");
}

export default async function Image({ params }) {
  const { id } = await params;
  const [p, bold, regular, iconSvg] = await Promise.all([
    getProductShareData(id),
    readFile(join(FONTS, "Geist-Bold.ttf")),
    readFile(join(FONTS, "Geist-Regular.ttf")),
    readFile(join(process.cwd(), "public/brand/riftea-icon.svg")).catch(() => null),
  ]);
  const icon = iconSvg ? toDataUrl(iconSvg, "image/svg+xml") : null;
  const raw = p ? await loadBuffer(p.coverUrl) : null;
  let cover = null;
  let bg = null;
  if (raw) {
    try {
      [cover, bg] = await Promise.all([coverCard(raw), backdrop(raw)]);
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
          background: "linear-gradient(135deg, #f97316 0%, #db2777 55%, #7c3aed 100%)",
          fontFamily: "Geist",
          color: "#ffffff",
        }}
      >
        {bg ? <img alt="" src={bg} width={1200} height={630} style={{ position: "absolute", top: 0, left: 0 }} /> : null}
        {/* Velo de marca para que el texto se lea siempre */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 1200,
            height: 630,
            display: "flex",
            background: bg
              ? "linear-gradient(100deg, rgba(0,0,0,0.05) 0%, rgba(124,58,237,0.55) 45%, rgba(219,39,119,0.85) 100%)"
              : "linear-gradient(135deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.1) 100%)",
          }}
        />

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
              boxShadow: "0 30px 60px rgba(0,0,0,0.45)",
              border: "6px solid rgba(255,255,255,0.95)",
            }}
          >
            {cover ? (
              <img alt="" src={cover} width={CW - 12} height={CH - 12} />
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
                  background: "rgba(17,17,17,0.6)",
                  fontSize: 24,
                  fontWeight: 700,
                  letterSpacing: 2,
                }}
              >
                {(p?.kind || "Contenido").toUpperCase()}
              </div>
              <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.05, textShadow: "0 2px 12px rgba(0,0,0,0.35)" }}>
                {title}
              </div>
              {p?.seller ? <div style={{ display: "flex", fontSize: 26, opacity: 0.9 }}>de {p.seller}</div> : null}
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
                  {p.tickets > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", fontSize: 22, lineHeight: 1.2 }}>
                      <span style={{ fontWeight: 700 }}>+ {p.tickets} ticket{p.tickets > 1 ? "s" : ""}</span>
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
                    background: "#ffffff",
                    color: "#db2777",
                    fontSize: 30,
                    fontWeight: 700,
                  }}
                >
                  Tocá para verlo →
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {icon ? (
                    <div style={{ display: "flex", width: 48, height: 48, borderRadius: 14, background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
                      <img alt="" src={icon} width={34} height={34} />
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
      fonts: [
        { name: "Geist", data: bold, weight: 700, style: "normal" },
        { name: "Geist", data: regular, weight: 400, style: "normal" },
      ],
    }
  );
  const jpg = await sharp(Buffer.from(await img.arrayBuffer())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return new Response(jpg, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}

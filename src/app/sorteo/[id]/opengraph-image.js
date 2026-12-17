// Imagen de 1200x630 que muestran WhatsApp, Facebook, X... al compartir un sorteo:
// la foto del premio, el título, el valor y cuánta gente ya participa.
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { getRaffleShareData, money } from "@/lib/raffle-share";

export const runtime = "nodejs";
export const revalidate = 300; // se actualiza cada 5 minutos como mucho
export const alt = "Sorteo en Riftea";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

const FONTS = join(process.cwd(), "src/assets/fonts");

// Las fotos se guardan en webp y el generador no lo lee: las pasamos a png
async function photoDataUrl(src) {
  if (!src) return null;
  try {
    let buf;
    if (/^https?:\/\//i.test(src)) {
      const res = await fetch(src, { cache: "no-store" });
      if (!res.ok) return null;
      buf = Buffer.from(await res.arrayBuffer());
    } else {
      buf = await readFile(join(process.cwd(), "public", src.replace(/^\/+/, "")));
    }
    const png = await sharp(buf)
      .resize(620, 465, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
      .flatten({ background: "#ffffff" })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

async function iconDataUrl() {
  try {
    const svg = await readFile(join(process.cwd(), "public/brand/riftea-icon.svg"));
    return `data:image/svg+xml;base64,${svg.toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function Image({ params }) {
  const { id } = await params;
  const [r, bold, regular, icon] = await Promise.all([
    getRaffleShareData(id),
    readFile(join(FONTS, "Geist-Bold.ttf")),
    readFile(join(FONTS, "Geist-Regular.ttf")),
    iconDataUrl(),
  ]);
  const photo = r ? await photoDataUrl(r.imageUrl) : null;

  const title = r?.title || "Sorteos y contenido digital";
  const titleSize = title.length > 48 ? 46 : title.length > 28 ? 54 : 64;
  const pct = r && r.max > 0 ? Math.min(1, r.applied / r.max) : 0;

  const img = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          padding: 48,
          gap: 44,
          background: "linear-gradient(135deg, #f97316 0%, #db2777 55%, #7c3aed 100%)",
          fontFamily: "Geist",
          color: "#ffffff",
        }}
      >
        {/* Foto del premio */}
        <div
          style={{
            display: "flex",
            width: 620,
            height: 465,
            borderRadius: 32,
            background: "#ffffff",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
          }}
        >
          {photo ? (
            <img alt="" src={photo} width={620} height={465} style={{ objectFit: "contain" }} />
          ) : icon ? (
            <img alt="" src={icon} width={220} height={220} />
          ) : null}
        </div>

        {/* Datos */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, height: 465, justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div
              style={{
                display: "flex",
                alignSelf: "flex-start",
                padding: "8px 20px",
                borderRadius: 999,
                background: "rgba(17,17,17,0.55)",
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: 2,
              }}
            >
              {r?.finished ? "SORTEO FINALIZADO" : "SORTEO"}
            </div>
            <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.05 }}>{title}</div>
            {r?.prizeValue ? (
              <div style={{ display: "flex", fontSize: 32, opacity: 0.95 }}>Premio valuado en {money(r.prizeValue)}</div>
            ) : null}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {r && r.max > 0 && !r.finished ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", width: "100%", height: 18, borderRadius: 9, background: "rgba(255,255,255,0.3)" }}>
                  <div style={{ display: "flex", width: `${Math.max(4, Math.round(pct * 100))}%`, height: 18, borderRadius: 9, background: "#ffffff" }} />
                </div>
                <div style={{ display: "flex", fontSize: 24 }}>
                  {r.applied > 0 ? `${r.applied} participando · quedan ${r.left} lugares` : `¡Sé de los primeros! · ${r.max} lugares`}
                </div>
              </div>
            ) : null}
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {icon ? (
                <div style={{ display: "flex", width: 64, height: 64, borderRadius: 18, background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
                  <img alt="" src={icon} width={46} height={46} />
                </div>
              ) : null}
              <div style={{ display: "flex", fontSize: 34, fontWeight: 700 }}>riftea.com</div>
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
  // En JPG pesa mucho menos que en PNG (WhatsApp descarta las imágenes pesadas)
  const jpg = await sharp(Buffer.from(await img.arrayBuffer())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return new Response(jpg, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}

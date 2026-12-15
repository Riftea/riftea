"use client";
// Arma la vista previa PÚBLICA de una imagen del pack, en el navegador del vendedor.
// Nunca se publica el original: la vista previa es chica, con marca de agua,
// y si el vendedor lo elige, además difuminada. El original va solo en el zip privado.

const MAX_SIDE = 900; // px del lado mayor

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`No se pudo leer "${file.name}"`));
    };
    img.src = url;
  });
}

function watermark(ctx, w, h) {
  const size = Math.max(18, Math.round(Math.min(w, h) / 14));
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = "RIFTEA · VISTA PREVIA";
  const stepY = size * 3.2;
  const stepX = ctx.measureText(text).width + size * 2;
  const reach = Math.hypot(w, h);
  for (let y = -reach; y <= reach; y += stepY) {
    const offset = (Math.round(y / stepY) % 2) * (stepX / 2);
    for (let x = -reach; x <= reach; x += stepX) {
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillText(text, x + offset, y);
      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      ctx.lineWidth = 1;
      ctx.strokeText(text, x + offset, y);
    }
  }
  ctx.restore();
}

/** Devuelve { blob, width, height } en WebP. */
export async function makePreview(file, { blurred = false } = {}) {
  const { img, url } = await loadImage(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");

    if (blurred) {
      // Difuminado fuerte: se intuyen formas y colores, pero no sirve para usarla
      const r = Math.round(Math.max(w, h) / 20);
      ctx.filter = `blur(${r}px) saturate(1.1)`;
      // Dibujamos un poco más grande para que el borde no quede transparente
      ctx.drawImage(img, -r * 2, -r * 2, w + r * 4, h + r * 4);
      ctx.filter = "none";
    } else {
      ctx.drawImage(img, 0, 0, w, h);
    }
    watermark(ctx, w, h);

    const blob = await new Promise((res) => canvas.toBlob(res, "image/webp", 0.72));
    if (!blob) throw new Error("Tu navegador no pudo generar la vista previa");
    return { blob, width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

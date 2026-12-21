// Imagen para historias (1080x1920): una "mini captura" de la publicación del sorteo
// (foto, título, premio, progreso y botón), con el link escrito y un QR chico.
// En Instagram la imagen no se puede tocar: el link va con el sticker "Enlace" (lo copiamos antes).
import { edgeColorOf } from "@/lib/edge-color";

const W = 1080;
const H = 1920;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function loadImage(src, cors = false) {
  return new Promise((res, rej) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

// Las fotos de Vercel Blob pasan por el optimizador de Next (mismo dominio) para poder dibujarlas en el canvas
async function loadPhoto(src) {
  if (!src) return null;
  const tries = [];
  if (/^https?:\/\//i.test(src)) {
    tries.push([`/_next/image?url=${encodeURIComponent(src)}&w=1080&q=85`, false]);
    tries.push([src, true]);
  } else {
    tries.push([src, false]);
  }
  for (const [u, cors] of tries) {
    try {
      return await loadImage(u, cors);
    } catch {}
  }
  return null;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = typeof r === "number" ? [r, r, r, r] : r;
  ctx.beginPath();
  ctx.moveTo(x + rr[0], y);
  ctx.lineTo(x + w - rr[1], y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr[1]);
  ctx.lineTo(x + w, y + h - rr[2]);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr[2], y + h);
  ctx.lineTo(x + rr[3], y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr[3]);
  ctx.lineTo(x, y + rr[0]);
  ctx.quadraticCurveTo(x, y, x + rr[0], y);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  // Si sobró texto, la última línea termina en "…"
  const used = lines.join(" ").split(/\s+/).length;
  if (used < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.trimEnd()}…`;
  }
  return lines;
}

const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

// Link corto para mostrar (sin https:// ni ?ref=)
export function displayUrl(url) {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`.replace(/\/$/, "");
  } catch {
    return url;
  }
}

/**
 * raffle: { title, imageUrl, prizeValue, applied, max } | null (página que no es sorteo)
 * product: { title, coverUrl, price, tickets, kind, icon } | null (contenido digital: tapa en vertical)
 * title/kicker: para las otras páginas (tienda)
 */
export async function buildStoryImage({ url, raffle, product, title, kicker = "Visitá" }) {
  const QRCode = (await import("qrcode")).default;
  const [qr, icon, photo] = await Promise.all([
    QRCode.toDataURL(url, { width: 360, margin: 1, color: { dark: "#1e1b4b", light: "#ffffff" } }).then((d) => loadImage(d)),
    loadImage("/brand/riftea-icon.svg").catch(() => null),
    loadPhoto(raffle?.imageUrl || product?.coverUrl),
  ]);

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  // Contenido: fondo blanco limpio para que resalte la tapa. Sorteo: fondo de marca
  const light = !!product;
  if (light) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#f97316");
    g.addColorStop(0.55, "#db2777");
    g.addColorStop(1, "#7c3aed");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // brillo suave arriba
    const glow = ctx.createRadialGradient(W * 0.2, 120, 10, W * 0.2, 120, 700);
    glow.addColorStop(0, "rgba(255,255,255,0.28)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  // Tarjeta (la "mini captura"): primero medimos el contenido para saber su alto
  const cx = 100, cy = 240, cw = W - 200;
  // Sorteo: foto 4:3 como en la página. Contenido: tapa más alta (vertical)
  const imgH = Math.round(cw * (product ? 0.92 : 0.75));
  const tx = cx + 44, tw = cw - 88;
  ctx.font = `800 60px ${FONT}`;
  const lines = wrapLines(ctx, raffle?.title || product?.title || title || "Riftea", tw, raffle || product ? 2 : 3);
  const hasPrize = !!(raffle && raffle.prizeValue);
  const hasBar = !!(raffle && Number(raffle.max) > 0);
  const hasPrice = !!product;
  const contentH = 64 + lines.length * 70 + (hasPrize ? 64 : 0) + (hasBar ? 104 : 0) + (hasPrice ? 138 : 0) + 30;
  const cardH = imgH + contentH + 100 + 40;
  // Centramos todo en la zona que no tapa Instagram (arriba la barra, abajo la de respuesta)
  const blockH = (cy - 120) + cardH + 44 + 214;
  const shift = Math.max(0, Math.round((1720 - 120 - blockH) / 2));
  ctx.save();
  ctx.translate(0, shift);

  // Marca (debajo de la barra de Instagram)
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `800 64px ${FONT}`;
  const brandW = ctx.measureText("Riftea").width;
  const iconS = 76;
  const bx = (W - (iconS + 18 + brandW)) / 2;
  if (icon) ctx.drawImage(icon, bx, 170 - iconS / 2, iconS, iconS);
  ctx.fillStyle = light ? "#18181b" : "#ffffff";
  ctx.fillText("Riftea", bx + iconS + 18, 172);

  ctx.save();
  ctx.shadowColor = light ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.25)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, cx, cy, cw, cardH, 44);
  ctx.fill();
  ctx.restore();
  if (light) {
    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = 3;
    roundRect(ctx, cx, cy, cw, cardH, 44);
    ctx.stroke();
  }

  // Foto
  ctx.save();
  roundRect(ctx, cx, cy, cw, imgH, [44, 44, 0, 0]);
  ctx.clip();
  if (photo) {
    let bg = "#ffffff";
    try {
      bg = edgeColorOf(photo) || "#f4f4f5";
    } catch {}
    ctx.fillStyle = bg;
    ctx.fillRect(cx, cy, cw, imgH);
    if (product) {
      // La tapa entera sobre una versión desenfocada de sí misma, para que llene el rectángulo
      const sc = Math.max(cw / photo.width, imgH / photo.height);
      ctx.save();
      ctx.filter = "blur(28px) brightness(0.9)";
      ctx.drawImage(photo, cx + (cw - photo.width * sc) / 2, cy + (imgH - photo.height * sc) / 2, photo.width * sc, photo.height * sc);
      ctx.restore();
    }
    const s = Math.min(cw / photo.width, imgH / photo.height);
    const pw = photo.width * s, ph = photo.height * s;
    ctx.drawImage(photo, cx + (cw - pw) / 2, cy + (imgH - ph) / 2, pw, ph);
  } else {
    const pg = ctx.createLinearGradient(cx, cy, cx + cw, cy + imgH);
    pg.addColorStop(0, "#fff7ed");
    pg.addColorStop(1, "#fae8ff");
    ctx.fillStyle = pg;
    ctx.fillRect(cx, cy, cw, imgH);
    ctx.textAlign = "center";
    ctx.font = `200px ${FONT}`;
    ctx.fillText(raffle ? "🎁" : product?.icon || "🛍️", cx + cw / 2, cy + imgH / 2);
  }
  ctx.restore();

  // Etiqueta sobre la foto
  ctx.font = `800 34px ${FONT}`;
  const tag = raffle ? "🎟️ SORTEO" : product ? `${product.icon || "✨"} ${String(product.kind || "Contenido").toUpperCase()}` : "✨ RIFTEA";
  const tagW = ctx.measureText(tag).width + 48;
  ctx.fillStyle = "rgba(17,17,17,0.78)";
  roundRect(ctx, cx + 28, cy + 28, tagW, 64, 32);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.fillText(tag, cx + 52, cy + 61);

  // Texto de la tarjeta
  let y = cy + imgH + 56;
  ctx.textAlign = "left";
  ctx.fillStyle = "#71717a";
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(raffle ? "Participá por" : product ? "Descargalo al instante" : kicker, tx, y);
  y += 64;

  ctx.fillStyle = "#18181b";
  ctx.font = `800 60px ${FONT}`;
  lines.forEach((l, i) => ctx.fillText(l, tx, y + i * 70));
  y += lines.length * 70 - 6;

  if (raffle) {
    if (hasPrize) {
      ctx.fillStyle = "#ea580c";
      ctx.font = `700 38px ${FONT}`;
      ctx.fillText(`Premio valuado en ${money(raffle.prizeValue)}`, tx, y);
      y += 52;
    }
    const max = Number(raffle.max) || 0;
    const applied = Math.max(0, Number(raffle.applied) || 0);
    if (hasBar) {
      const pct = Math.min(1, applied / max);
      ctx.fillStyle = "#f4f4f5";
      roundRect(ctx, tx, y, tw, 26, 13);
      ctx.fill();
      if (pct > 0) {
        const bar = ctx.createLinearGradient(tx, 0, tx + tw, 0);
        bar.addColorStop(0, "#f97316");
        bar.addColorStop(1, "#db2777");
        ctx.fillStyle = bar;
        roundRect(ctx, tx, y, Math.max(26, tw * pct), 26, 13);
        ctx.fill();
      }
      y += 58;
      ctx.fillStyle = "#52525b";
      ctx.font = `600 32px ${FONT}`;
      const left = Math.max(0, max - applied);
      ctx.fillText(applied > 0 ? `${applied} participando · quedan ${left} lugares` : `¡Sé de los primeros! · ${max} lugares`, tx, y);
      y += 50;
    }
  }

  if (product) {
    y += 56;
    ctx.font = `900 64px ${FONT}`;
    const priceTxt = product.price > 0 ? money(product.price) : "GRATIS";
    const pw = ctx.measureText(priceTxt).width + 56;
    ctx.fillStyle = "#facc15";
    roundRect(ctx, tx, y - 46, pw, 92, 24);
    ctx.fill();
    ctx.fillStyle = "#1c1917";
    ctx.fillText(priceTxt, tx + 28, y + 2);
    if (false && product.tickets > 0) { // los tickets de regalo son sorpresa
      ctx.fillStyle = "#7c3aed";
      ctx.font = `800 34px ${FONT}`;
      ctx.fillText(`+ ${product.tickets} ticket${product.tickets > 1 ? "s" : ""}`, tx + pw + 24, y - 16);
      ctx.fillStyle = "#71717a";
      ctx.font = `600 30px ${FONT}`;
      ctx.fillText("para sorteos", tx + pw + 24, y + 22);
    }
  }

  // Botón (como en la página)
  const btnY = cy + cardH - 40 - 100;
  const bg2 = ctx.createLinearGradient(tx, 0, tx + tw, 0);
  bg2.addColorStop(0, "#f97316");
  bg2.addColorStop(1, "#db2777");
  ctx.fillStyle = bg2;
  roundRect(ctx, tx, btnY, tw, 100, 50);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.font = `800 44px ${FONT}`;
  ctx.fillText(raffle ? "PARTICIPAR" : product ? "VER CONTENIDO" : "ENTRAR", tx + tw / 2, btnY + 52);

  // Pie: link escrito + QR chico (por encima de la barra de respuesta de Instagram)
  const footY = cy + cardH + 44;
  const qrS = 170;
  const qx = W - 100 - qrS - 24;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, qx, footY, qrS + 24, qrS + 24, 24);
  ctx.fill();
  if (light) {
    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.drawImage(qr, qx + 12, footY + 12, qrS, qrS);

  ctx.textAlign = "left";
  ctx.fillStyle = light ? "#52525b" : "rgba(255,255,255,0.85)";
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText("Entrá desde el link 🔗", 100, footY + 46);
  ctx.fillStyle = light ? "#ea580c" : "#ffffff";
  ctx.font = `800 36px ${FONT}`;
  const short = wrapLines(ctx, displayUrl(url).replace(/\//g, "/ ").trim(), qx - 100 - 30, 2).map((l) => l.replace(/\/ /g, "/"));
  short.forEach((l, i) => ctx.fillText(l, 100, footY + 98 + i * 44));
  ctx.fillStyle = light ? "#71717a" : "rgba(255,255,255,0.75)";
  ctx.font = `500 28px ${FONT}`;
  ctx.fillText("o escaneá el QR desde otro celu →", 100, footY + 98 + short.length * 44 + 10);

  ctx.restore();
  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

// Color promedio de la tapa (para el fondo de la historia, estilo Spotify)
function averageColor(img) {
  try {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
    // Más saturado que el promedio (el promedio suele dar un marrón apagado)
    const avg = [r / n, g / n, b / n];
    const gray = (avg[0] + avg[1] + avg[2]) / 3;
    return avg.map((v) => Math.max(0, Math.min(255, Math.round(gray + (v - gray) * 1.8))));
  } catch {
    return [234, 88, 12]; // naranja Riftea si la tapa no se puede leer
  }
}
const rgb = ([r, g, b], k = 1) => `rgb(${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)})`;

/**
 * Historia de contenido (1080x1920), estilo tarjeta de Spotify: fondo del color de la tapa,
 * tarjeta oscura con la tapa grande, título, creador, precio y la marca. Sin QR: en WhatsApp el
 * link va en el texto del estado y en Instagram con el sticker "Enlace" (lo copiamos antes).
 * product: { title, coverUrl, price, kind, icon, seller }
 */
export async function buildProductStory({ product, title }) {
  const [icon, photo] = await Promise.all([loadImage("/brand/riftea-icon.svg").catch(() => null), loadPhoto(product?.coverUrl)]);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  // Fondo: el color de la tapa, de más claro arriba a más oscuro abajo
  const base = photo ? averageColor(photo) : [234, 88, 12];
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, rgb(base, 1.05));
  bg.addColorStop(1, rgb(base, 0.55));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Tarjeta
  const cw = 760, pad = 44;
  const coverW = cw - pad * 2, coverH = Math.round(coverW * 1.5); // tapa 2:3
  const name = product?.title || title || "Riftea";
  ctx.font = `800 64px ${FONT}`;
  const lines = wrapLines(ctx, name, coverW, 2);
  const cardH = pad + coverH + 56 + lines.length * 74 + (product?.seller ? 56 : 0) + 40 + 84 + pad;
  const cx = (W - cw) / 2;
  const cy = Math.max(120, Math.round((H - cardH) / 2) - 20);

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = rgb(base, 0.22);
  roundRect(ctx, cx, cy, cw, cardH, 36);
  ctx.fill();
  ctx.restore();

  // Tapa
  const ix = cx + pad, iy = cy + pad;
  ctx.save();
  roundRect(ctx, ix, iy, coverW, coverH, 20);
  ctx.clip();
  if (photo) {
    const s = Math.max(coverW / photo.width, coverH / photo.height);
    const w = photo.width * s, h = photo.height * s;
    ctx.drawImage(photo, ix + (coverW - w) / 2, iy + (coverH - h) / 2, w, h);
  } else {
    ctx.fillStyle = rgb(base, 0.8);
    ctx.fillRect(ix, iy, coverW, coverH);
    ctx.font = `200px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(product?.icon || "✨", ix + coverW / 2, iy + coverH / 2 + 70);
  }
  ctx.restore();

  // Título y creador
  let y = iy + coverH + 56 + 56;
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 64px ${FONT}`;
  lines.forEach((l, i) => ctx.fillText(l, ix, y + i * 74));
  y += (lines.length - 1) * 74;
  if (product?.seller) {
    y += 56;
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = `500 40px ${FONT}`;
    ctx.fillText(wrapLines(ctx, String(product.seller).toUpperCase(), coverW, 1)[0] || "", ix, y);
  }

  // Pie: marca a la izquierda, precio a la derecha
  y += 40;
  const rowY = y + 20;
  if (icon) ctx.drawImage(icon, ix, rowY, 64, 64);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 44px ${FONT}`;
  ctx.fillText("Riftea", ix + (icon ? 80 : 0), rowY + 48);
  const priceTxt = product?.price > 0 ? `$${Number(product.price).toLocaleString("es-AR")}` : "GRATIS";
  ctx.font = `900 44px ${FONT}`;
  const pw = ctx.measureText(priceTxt).width + 48;
  ctx.fillStyle = "#facc15";
  roundRect(ctx, ix + coverW - pw, rowY, pw, 68, 34);
  ctx.fill();
  ctx.fillStyle = "#18181b";
  ctx.textAlign = "center";
  ctx.fillText(priceTxt, ix + coverW - pw / 2, rowY + 50);

  // Debajo de la tarjeta: tipo de contenido
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = `700 38px ${FONT}`;
  const kind = `${product?.icon || "✨"} ${String(product?.kind || "Contenido digital").toUpperCase()}`;
  ctx.fillText(kind, W / 2, Math.min(H - 80, cy + cardH + 90));

  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

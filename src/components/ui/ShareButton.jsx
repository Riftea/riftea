// components/ui/ShareButton.jsx
"use client";
// Compartir un sorteo:
// - "Compartir en el celular…" abre el menú nativo (WhatsApp, Instagram, TikTok, lo que tenga instalado).
// - En la compu: WhatsApp, Facebook, X y copiar link.
// - "Imagen para historia": PNG 1080x1920 con el QR del sorteo (ideal para Instagram/TikTok).
// - Si el usuario está logueado, el link lleva su código de referido (?ref=).
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "next-auth/react";
import { FaWhatsapp, FaFacebookF, FaXTwitter, FaTelegram, FaInstagram, FaLink, FaShareNodes, FaQrcode } from "react-icons/fa6";

let cachedRefCode = null;
async function getMyRefCode() {
  if (cachedRefCode !== null) return cachedRefCode;
  try {
    const r = await fetch("/api/referrals", { cache: "no-store" });
    const j = await r.json();
    cachedRefCode = r.ok && j?.code ? j.code : "";
  } catch {
    cachedRefCode = "";
  }
  return cachedRefCode;
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || "").split(/\s+/);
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
  return lines;
}

async function buildStoryImage({ title, url, applied, max, kicker = "¡Participá por", footer = "Sorteo verificable · el ganador sale con azar público" }) {
  const QRCode = (await import("qrcode")).default;
  const qrData = await QRCode.toDataURL(url, { width: 640, margin: 1 });
  const qr = await new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = qrData;
  });

  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const ctx = c.getContext("2d");

  const g = ctx.createLinearGradient(0, 0, 1080, 1920);
  g.addColorStop(0, "#4f46e5");
  g.addColorStop(1, "#c026d3");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1080, 1920);

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.font = "bold 72px system-ui, sans-serif";
  ctx.fillText("Riftea", 540, 180);

  ctx.font = "600 44px system-ui, sans-serif";
  ctx.fillText(kicker, 540, 330);

  ctx.font = "bold 76px system-ui, sans-serif";
  const lines = wrapLines(ctx, title, 940, 4);
  lines.forEach((l, i) => ctx.fillText(l, 540, 440 + i * 92));

  const afterTitle = 440 + lines.length * 92 + 40;
  if (max) {
    ctx.font = "500 44px system-ui, sans-serif";
    const left = Math.max(0, max - applied);
    ctx.fillText(`Quedan ${left} de ${max} lugares`, 540, afterTitle);
  }

  const qrY = Math.max(afterTitle + 60, 900);
  ctx.fillStyle = "#ffffff";
  const pad = 30;
  ctx.fillRect(540 - 320 - pad, qrY - pad, 640 + pad * 2, 640 + pad * 2);
  ctx.drawImage(qr, 540 - 320, qrY, 640, 640);

  ctx.fillStyle = "#ffffff";
  ctx.font = "600 40px system-ui, sans-serif";
  ctx.fillText("Escaneá el QR o entrá al link", 540, qrY + 640 + 110);
  ctx.font = "400 30px system-ui, sans-serif";
  ctx.fillText(footer, 540, qrY + 640 + 170);

  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

// Sirve para sorteos (raffle) y para cualquier otra página (title + text), por ejemplo una tienda.
export default function ShareButton({ raffle, title: titleProp, text: textProp, className = "", size = "sm", variant = "ghost", label = "Compartir", full = false }) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [qr, setQr] = useState(null); // dataURL del QR en grande
  const boxRef = useRef(null);

  const applied = Number(raffle?.stats?.participationsCount ?? raffle?._count?.participations ?? 0);
  const max = Number(raffle?.stats?.maxParticipants ?? raffle?.maxParticipants ?? 0);
  const title = titleProp || raffle?.title || "este premio";

  const text = useMemo(() => {
    if (textProp) return textProp;
    const progreso = max ? ` (quedan ${Math.max(0, max - applied)} lugares)` : "";
    return `Participá por "${title}" en Riftea${progreso}. El ganador sale con azar público verificable.`;
  }, [title, applied, max, textProp]);

  useEffect(() => {
    function onDoc(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, []);

  async function buildUrl() {
    const u = new URL(window.location.href);
    u.hash = "";
    if (session?.user) {
      const code = await getMyRefCode();
      if (code) u.searchParams.set("ref", code);
    }
    return u.toString();
  }

  async function handleClick(e) {
    e.stopPropagation();
    if (!open) setShareUrl(await buildUrl());
    setOpen((o) => !o);
  }

  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share;

  async function nativeShare() {
    try {
      await navigator.share({ title, text, url: shareUrl });
    } catch {}
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  async function storyImage() {
    setBusy(true);
    try {
      const url = shareUrl || (await buildUrl());
      const blob = await buildStoryImage({ title, url, applied, max, kicker: raffle ? "¡Participá por" : "Visitá", ...(raffle ? {} : { footer: "Contenido digital · cada compra te regala tickets" }) });
      const file = new File([blob], raffle ? "riftea-sorteo.png" : "riftea.png", { type: "image/png" });
      if (navigator?.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title, text });
          return;
        } catch (err) {
          if (err?.name === "AbortError") return;
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = raffle ? "riftea-sorteo.png" : "riftea.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } finally {
      setBusy(false);
    }
  }

  async function showQr() {
    const url = shareUrl || (await buildUrl());
    const QRCode = (await import("qrcode")).default;
    const data = await QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M", color: { dark: "#1e1b4b", light: "#ffffff" } });
    setOpen(false);
    setQr({ data, url });
  }

  function downloadQr() {
    const a = document.createElement("a");
    a.href = qr.data;
    a.download = raffle ? "riftea-sorteo-qr.png" : "riftea-qr.png";
    a.click();
  }

  useEffect(() => {
    if (!qr) return;
    const onKey = (e) => e.key === "Escape" && setQr(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qr]);

  const enc = encodeURIComponent;
  const links = [
    { name: "WhatsApp", icon: <NetIcon bg="#25D366"><FaWhatsapp className="h-4 w-4" /></NetIcon>, href: `https://wa.me/?text=${enc(`${text} ${shareUrl}`)}` },
    { name: "Facebook", icon: <NetIcon bg="#1877F2"><FaFacebookF className="h-3.5 w-3.5" /></NetIcon>, href: `https://www.facebook.com/sharer/sharer.php?u=${enc(shareUrl)}` },
    { name: "X", icon: <NetIcon bg="#000000"><FaXTwitter className="h-3.5 w-3.5" /></NetIcon>, href: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(shareUrl)}` },
    { name: "Telegram", icon: <NetIcon bg="#229ED9"><FaTelegram className="h-4 w-4" /></NetIcon>, href: `https://t.me/share/url?url=${enc(shareUrl)}&text=${enc(text)}` },
  ];

  const baseClasses =
    variant === "solid" || variant === "soft"
      ? "bg-card hover:bg-hover text-fg"
      : "bg-transparent hover:bg-hover text-fg/90";
  const pad = size === "sm" ? "px-3 py-2 text-xs" : "px-4 py-2 text-sm";

  return (
    <div ref={boxRef} className={`relative ${full ? "block" : "inline-block"}`}>
      <button
        onClick={handleClick}
        className={`inline-flex items-center gap-2 rounded-lg ${full ? "w-full justify-center" : ""} ${pad} ${baseClasses} ${className}`}
        title={raffle ? "Compartir sorteo" : "Compartir"}
      >
        <FaShareNodes className={size === "sm" ? "w-4 h-4" : "w-[18px] h-[18px]"} />
        {label}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-60 rounded-xl bg-elev text-fg shadow-xl border border-line p-2 text-sm">
          {canNativeShare && (
            <button onClick={nativeShare} className="w-full flex items-center gap-3 text-left px-3 py-2 rounded-lg hover:bg-hover font-medium">
              <NetIcon bg="#f97316"><FaShareNodes className="h-3.5 w-3.5" /></NetIcon> Más apps (Instagram, TikTok…)
            </button>
          )}
          {links.map((l) => (
            <a
              key={l.name}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-hover"
            >
              {l.icon}
              {l.name}
            </a>
          ))}
          <button onClick={copy} className="w-full flex items-center gap-3 text-left px-3 py-2 rounded-lg hover:bg-hover">
            <NetIcon bg="#64748b"><FaLink className="h-3.5 w-3.5" /></NetIcon>
            {copied ? "¡Link copiado!" : "Copiar link"}
          </button>
          <button onClick={showQr} className="w-full flex items-center gap-3 text-left px-3 py-2 rounded-lg hover:bg-hover">
            <NetIcon bg="#1e1b4b"><FaQrcode className="h-3.5 w-3.5" /></NetIcon>
            Mostrar QR
          </button>
          <button
            onClick={storyImage}
            disabled={busy}
            className="w-full flex items-center gap-3 text-left px-3 py-2 rounded-lg hover:bg-hover disabled:opacity-50"
          >
            <NetIcon bg="linear-gradient(45deg,#f58529,#dd2a7b,#8134af)"><FaInstagram className="h-4 w-4" /></NetIcon>
            {busy ? "Generando…" : "Imagen para historia (Instagram/TikTok)"}
          </button>
          {session?.user && <p className="px-3 pt-1 text-[11px] text-subtle">El link incluye tu código de referido.</p>}
        </div>
      )}

      {qr &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" onClick={() => setQr(null)}>
            <div className="w-full max-w-xs rounded-2xl bg-elev ring-1 ring-line p-5 text-center text-fg" onClick={(e) => e.stopPropagation()}>
              <p className="font-bold leading-tight">{title}</p>
              <p className="mt-1 text-xs text-muted">Escaneá con la cámara del celular para abrirlo.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr.data} alt="Código QR" className="mx-auto mt-4 w-full max-w-[16rem] rounded-xl bg-white p-1" />
              <p className="mt-3 break-all text-[11px] text-subtle">{qr.url}</p>
              <div className="mt-4 flex gap-2">
                <button onClick={downloadQr} className="flex-1 rounded-xl bg-orange-500 hover:bg-orange-600 px-3 py-2.5 text-sm font-semibold text-white">
                  Descargar QR
                </button>
                <button onClick={() => setQr(null)} className="flex-1 rounded-xl bg-hover px-3 py-2.5 text-sm font-semibold">
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

/** Circulito con el color y el ícono de cada red (íconos de react-icons / Font Awesome) */
function NetIcon({ bg, bold = false, children }) {
  return (
    <span
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white text-sm leading-none ${bold ? "font-extrabold" : ""}`}
      style={{ background: bg }}
      aria-hidden
    >
      {children}
    </span>
  );
}

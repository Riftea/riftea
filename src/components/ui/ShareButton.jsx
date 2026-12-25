// components/ui/ShareButton.jsx
"use client";
// Compartir un sorteo:
// - "Compartir en el celular…" abre el menú nativo (WhatsApp, Instagram, TikTok, lo que tenga instalado).
// - En la compu: WhatsApp, Facebook, X y copiar link.
// - "Imagen para historia": PNG 1080x1920 que parece la publicación del sorteo (foto, premio, progreso),
//   con el link escrito y un QR chico. Antes de compartir se ve la vista previa y se copia el link
//   (en Instagram la imagen no se puede tocar: el link va con el sticker "Enlace").
// - Si el usuario está logueado, el link lleva su código de referido (?ref=).
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "next-auth/react";
import { buildStoryImage, buildProductStory, displayUrl } from "@/lib/story-image";
import { productOgPath, raffleOgPath } from "@/lib/og-version";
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

// Sirve para sorteos (raffle) y para cualquier otra página (title + text), por ejemplo una tienda.
export default function ShareButton({ raffle, product, title: titleProp, text: textProp, className = "", size = "sm", variant = "ghost", label = "Compartir", full = false, align = "right" }) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [qr, setQr] = useState(null); // dataURL del QR en grande
  const [story, setStory] = useState(null); // { blob, src, url, copied }
  const boxRef = useRef(null);

  const applied = Number(raffle?.stats?.participationsCount ?? raffle?._count?.participations ?? 0);
  const max = Number(raffle?.stats?.maxParticipants ?? raffle?.maxParticipants ?? 0);
  const title = titleProp || raffle?.title || product?.title || "este premio";

  const text = useMemo(() => {
    if (textProp) return textProp;
    if (product) {
      const extra = ""; // los tickets de regalo son sorpresa
      return `Mirá "${title}" en Riftea: se descarga al instante${extra}.`;
    }
    return `🎁 Sorteo: ${title}. ¡Participá!`;
  }, [title, applied, max, textProp, product]);

  // Apenas se ve el botón, dejamos lista la imagen de vista previa en la caché
  useEffect(() => {
    warmPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, product?.coverUrl, raffle?.id, raffle?.imageUrl]);

  // Precargamos el código de referido para que el menú abra al toque
  useEffect(() => {
    if (session?.user) getMyRefCode();
  }, [session?.user]);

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
    // Link corto: riftea.com/ludo o riftea.com/s/k7p2 (los largos siguen andando)
    try {
      const r = await fetch(`/api/short?path=${encodeURIComponent(u.pathname)}`, { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      if (j?.url) {
        const short = new URL(j.url);
        u.protocol = short.protocol;
        u.host = short.host;
        u.pathname = short.pathname;
        u.search = "";
      }
    } catch {}
    if (session?.user) {
      const code = await getMyRefCode();
      if (code) u.searchParams.set("ref", code);
    }
    return u.toString();
  }

  // Genera la imagen de vista previa antes de que WhatsApp/Facebook la pidan (si tarda, mandan el link sin foto)
  function warmPreview() {
    const path = product?.id ? productOgPath(product.id, product.coverUrl) : raffle?.id ? raffleOgPath(raffle.id, raffle.imageUrl) : null;
    if (path) fetch(path, { cache: "no-store" }).catch(() => {});
  }

  async function handleClick(e) {
    e.stopPropagation();
    if (!open) warmPreview();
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
      const blob = !raffle && product ? await buildProductStory({ product, title }) : await buildStoryImage({
        url,
        raffle: raffle ? { title, imageUrl: raffle.imageUrl, prizeValue: raffle.prizeValue, applied, max } : null,
        product: !raffle && product ? { ...product, title } : null,
        title,
        kicker: "Visitá",
      });
      // Copiamos el link ya, para pegarlo en el sticker "Enlace" de la historia
      let copiedNow = false;
      try {
        await navigator.clipboard.writeText(url);
        copiedNow = true;
      } catch {}
      setOpen(false);
      setStory({ blob, src: URL.createObjectURL(blob), url, copied: copiedNow });
    } finally {
      setBusy(false);
    }
  }

  const storyName = raffle ? "riftea-sorteo.png" : product ? "riftea-contenido.png" : "riftea.png";
  const storyFile = () => new File([story.blob], storyName, { type: "image/png" });
  const canShareFiles = (() => {
    try {
      return !!story && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [storyFile()] });
    } catch {
      return false;
    }
  })();

  async function shareStory() {
    try {
      // En el estado de WhatsApp el texto queda como pie de la foto y el link se puede tocar.
      // Instagram ignora el texto: ahí va el sticker "Enlace" (el link ya está copiado).
      try {
        await navigator.share({ files: [storyFile()], text: `${title} 👉 ${story.url}` });
      } catch (e) {
        if (e?.name === "AbortError") return;
        await navigator.share({ files: [storyFile()] });
      }
    } catch {}
  }

  function downloadStory() {
    const a = document.createElement("a");
    a.href = story.src;
    a.download = storyName;
    a.click();
  }

  async function copyStoryLink() {
    try {
      await navigator.clipboard.writeText(story.url);
      setStory((s) => (s ? { ...s, copied: true } : s));
    } catch {}
  }

  function closeStory() {
    if (story?.src) URL.revokeObjectURL(story.src);
    setStory(null);
  }

  useEffect(() => {
    if (!story) return;
    const onKey = (e) => e.key === "Escape" && closeStory();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story]);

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
        <div className={`absolute ${align === "left" ? "left-0" : "right-0"} z-50 mt-2 w-60 rounded-xl bg-elev text-fg shadow-xl border border-line p-2 text-sm`}>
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

      {story &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-3 sm:p-4" onClick={closeStory}>
            <div
              className="flex max-h-[96vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-elev text-fg ring-1 ring-line sm:flex-row sm:max-w-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-center bg-black/80 p-3 sm:w-[46%]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={story.src} alt="Vista previa de la historia" className="max-h-[42vh] rounded-xl shadow-lg sm:max-h-[78vh]" />
              </div>
              <div className="flex flex-col gap-3 overflow-y-auto p-4 sm:p-5">
                <div>
                  <p className="text-lg font-bold">Tu historia está lista</p>
                  <p className="text-xs text-muted">En Instagram la imagen no se puede tocar: el link va con el sticker de enlace.</p>
                </div>
                <ol className="space-y-2 text-sm">
                  <li className="flex gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-orange-500 text-xs font-bold text-white">1</span>
                    <span>{canShareFiles ? "Tocá “Compartir imagen” y elegí Estado de WhatsApp o Instagram → Historia. En Instagram agregá el sticker “Enlace” y pegá el link (ya está copiado)." : "Descargá la imagen y subila como historia o estado, con el link."}</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-orange-500 text-xs font-bold text-white">2</span>
                    <span>Tocá el ícono de stickers y elegí <b>🔗 Enlace</b>.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-orange-500 text-xs font-bold text-white">3</span>
                    <span>Pegá el link {story.copied ? <b className="text-emerald-600 dark:text-emerald-400">(ya está copiado ✓)</b> : "(copialo abajo)"} y ponelo arriba del botón Participar.</span>
                  </li>
                </ol>
                <p className="break-all rounded-lg bg-hover px-3 py-2 text-[11px] text-muted">{displayUrl(story.url)}</p>
                <div className="mt-auto grid gap-2">
                  {canShareFiles && (
                    <button onClick={shareStory} className="rounded-xl bg-gradient-to-r from-orange-500 to-pink-600 px-4 py-3 text-sm font-bold text-white">
                      Compartir imagen
                    </button>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={copyStoryLink} className="rounded-xl bg-hover px-3 py-2.5 text-sm font-semibold ring-1 ring-line">
                      {story.copied ? "Link copiado ✓" : "Copiar link"}
                    </button>
                    <button onClick={downloadStory} className="rounded-xl bg-hover px-3 py-2.5 text-sm font-semibold ring-1 ring-line">
                      Descargar
                    </button>
                  </div>
                  <button onClick={closeStory} className="rounded-xl px-3 py-2 text-sm text-muted hover:text-fg">
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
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

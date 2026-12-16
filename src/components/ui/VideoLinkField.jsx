"use client";
// Link de video del sorteo: YouTube, Instagram, TikTok o Facebook, con vista previa.
import { useEffect, useState } from "react";
import { parseVideoUrl, isResolvableShortlink, VIDEO_SOURCES_TEXT } from "@/lib/video-embed";

export function VideoEmbed({ video, title = "Video", className = "" }) {
  if (!video?.embed) return null;
  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-line bg-black ${video.vertical ? "aspect-[4/5]" : "aspect-video"} ${className}`}>
      <iframe
        src={video.embed}
        title={title}
        className={video.vertical ? "absolute inset-y-0 left-1/2 h-full -translate-x-1/2 aspect-[9/16]" : "absolute inset-0 h-full w-full"}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        loading="lazy"
        scrolling="no"
      />
    </div>
  );
}

export default function VideoLinkField({ value, onChange, disabled }) {
  const [resolving, setResolving] = useState(false);
  const [resolveErr, setResolveErr] = useState("");

  // Link corto (lo que da "Compartir" en el celu): lo abrimos y lo cambiamos por el completo
  useEffect(() => {
    setResolveErr("");
    if (!isResolvableShortlink(value)) return;
    let alive = true;
    setResolving(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/video/resolve?url=${encodeURIComponent(value.trim())}`);
        const j = await r.json().catch(() => ({}));
        if (!alive) return;
        if (r.ok && j.url) onChange(j.url);
        else setResolveErr(j.error || "No pudimos abrir ese link corto. Copiá el link completo del video.");
      } catch {
        if (alive) setResolveErr("No pudimos abrir ese link corto. Copiá el link completo del video.");
      } finally {
        if (alive) setResolving(false);
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const parsed = parseVideoUrl(value);
  const v = parsed?.shortlink ? (resolving ? null : resolveErr ? { error: resolveErr } : null) : parsed;
  return (
    <div>
      <label className="block text-sm font-medium text-fg mb-1">Video promocional (opcional)</label>
      <p className="mb-2 text-xs text-muted">
        Pegá el link de tu video de {VIDEO_SOURCES_TEXT}. Tiene que ser público (en YouTube sirve “No listado”).
      </p>
      <input
        type="url"
        inputMode="url"
        placeholder="https://www.instagram.com/reel/…  ·  https://www.tiktok.com/@…/video/…"
        className={`w-full bg-hover border rounded-xl px-4 py-3.5 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 text-fg placeholder:text-subtle ${
          v?.error ? "border-red-500" : "border-line"
        }`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      />
      {resolving && <p className="mt-2 text-sm text-muted">Abriendo el link…</p>}
      {v?.error && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{v.error}</p>}
      {v && !v.error && (
        <div className="mt-3">
          <p className="mb-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">✓ Video de {v.label}</p>
          <VideoEmbed video={v} title="Vista previa del video" className="max-w-md" />
          <p className="mt-2 text-xs text-muted">Si no se ve acá, revisá que el video sea público.</p>
        </div>
      )}
    </div>
  );
}

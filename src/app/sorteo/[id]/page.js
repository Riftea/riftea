// src/app/sorteo/[id]/page.js
"use client";

import { orderFreeChances } from "@/lib/chances";
import { parseVideoUrl } from "@/lib/video-embed";
import { stripAutoLines } from "@/lib/description";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useSession, signIn } from "next-auth/react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import RaffleVerify from "@/components/raffle/RaffleVerify";
import FitImage from "@/components/ui/FitImage";
import Image from "next/image";
import ParticipateModal from "@/components/raffle/ParticipateModal";
import ShareButton from "@/components/ui/ShareButton";
import dynamic from "next/dynamic";
const ServiceZoneMap = dynamic(() => import("@/components/ui/ServiceZone").then((m) => m.ServiceZoneMap), { ssr: false });

/* ======================= Helpers ======================= */

function parseMinFromDescription(desc = "") {
  const m1 = String(desc).match(/Mínimo de (?:tickets|chances) por participante:\s*(\d+)/i);
  if (m1) return { min: Math.max(1, parseInt(m1[1], 10)), mandatory: false };

  const m2 = String(desc).match(/Cada participante debe comprar al menos\s*(\d+)/i);
  if (m2) return { min: Math.max(1, parseInt(m2[1], 10)), mandatory: true };

  return { min: 1, mandatory: false };
}

function pickNumber(...cands) {
  for (const v of cands) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function deepCountAll(obj) {
  return (
    toNum(obj?._count?._all) ??
    toNum(obj?._count?.participations) ??
    toNum(obj?.count?.all) ??
    toNum(obj?.count) ??
    toNum(obj?.total) ??
    null
  );
}

function extractProgressPayload(raw) {
  const list =
    (Array.isArray(raw?.participants) && raw.participants) ||
    (Array.isArray(raw?.data) && raw.data) ||
    (Array.isArray(raw?.items) && raw.items) ||
    (Array.isArray(raw) ? raw : []);

  const applied =
    toNum(raw?.stats?.participationsCount) ??
    toNum(raw?.stats?.totalParticipations) ??
    toNum(raw?.participationsCount) ??
    toNum(raw?.totalParticipations) ??
    deepCountAll(raw) ??
    toNum(raw?.applied) ??
    (Array.isArray(list) ? list.length : null) ??
    0;

  const max =
    toNum(raw?.stats?.maxParticipants) ??
    toNum(raw?.maxParticipants) ??
    toNum(raw?.stats?.capacity) ??
    toNum(raw?.capacity) ??
    toNum(raw?.max) ??
    toNum(raw?.limit) ??
    toNum(raw?.target) ??
    toNum(raw?.goal) ??
    null;

  return { list: Array.isArray(list) ? list : [], applied, max };
}

function safeTicketCode(p) {
  return (
    p?.ticket?.code ||
    p?.ticketCode ||
    (p?.id ? String(p.id).slice(-6) : null) ||
    "Código oculto"
  );
}

function participantKey(p, fallbackIndex) {
  return (
    p?.userId ||
    p?.user?.id ||
    p?.user?.email ||
    p?.email ||
    (p?.user?.name ? `name:${p.user.name}` : null) ||
    `anon-${fallbackIndex}`
  );
}

function groupParticipants(list) {
  const map = new Map();
  list.forEach((p, idx) => {
    const key = String(participantKey(p, idx));
    if (!map.has(key)) {
      map.set(key, {
        key,
        name: p?.user?.name || p?.name || "Usuario",
        avatar: p?.user?.image || p?.userImage || null,
        userId: p?.userId || p?.user?.id || null,
        tickets: [],
        isWinner: !!p?.isWinner,
        isVerified: !!p?.user?.verified || !!p?.userVerified,
      });
    }
    const g = map.get(key);
    g.tickets.push({
      id: p?.ticket?.id || p?.id || `${key}-${g.tickets.length}`,
      code: safeTicketCode(p),
      isWinner: !!p?.isWinner,
      raw: p,
    });
    if (p?.isWinner) g.isWinner = true;
  });
  return Array.from(map.values());
}

function initials(name = "Usuario") {
  const parts = String(name).trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || "").join("") || "U";
}

/** Embellece el título */
function beautifyTitle(s = "") {
  const t = String(s).trim();
  if (!t) return "";
  const isAllCaps = t === t.toUpperCase();
  const isAllLower = t === t.toLowerCase();
  if (isAllCaps || isAllLower) {
    const lower = t.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/* ===== Ícono de Ticket con muescas ===== */
function TicketIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} role="img">
      <path
        d="M8 14a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v5a4 4 0 1 0 0 10v5a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4v-5a4 4 0 1 0 0-10v-5z"
        fill="currentColor"
      />
      <path
        d="M24 10v28"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="2 6"
        className="opacity-70"
        fill="none"
      />
    </svg>
  );
}

/* ======================= Progress animada local ======================= */
function FancyProgress({ current = 0, target = 1 }) {
  const pct = Math.max(0, Math.min(100, Math.round((current / Math.max(1, target)) * 100)));

  return (
    <div className="w-full h-4 rounded-full bg-hover overflow-hidden relative ring-1 ring-line">
      <div
        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 relative shadow-[0_0_16px_rgba(45,212,191,0.7)] transition-[width] duration-700 ease-out"
        style={{ width: `${pct}%` }}
      >
        <div className="absolute inset-0 opacity-20 progress-stripes" />
        <div
          className="absolute inset-0 bg-black/10 dark:bg-white/20 mix-blend-overlay pointer-events-none"
          style={{ maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.15), rgba(0,0,0,0.6))" }}
        />
      </div>

      <style jsx>{`
        .progress-stripes {
          background-image: linear-gradient(
            45deg,
            rgba(255,255,255,0.6) 25%,
            transparent 25%,
            transparent 50%,
            rgba(255,255,255,0.6) 50%,
            rgba(255,255,255,0.6) 75%,
            transparent 75%,
            transparent
          );
          background-size: 16px 16px;
          animation: progress-move 1.6s linear infinite;
        }
        @keyframes progress-move {
          from { background-position: 0 0; }
          to   { background-position: 16px 0; }
        }
      `}</style>
    </div>
  );
}

/* ======================= Barra de tiempo ("me arriesgo") ======================= */
// Avanza de a 15 minutos hasta la hora del sorteo.
function TimeProgress({ start, end }) {
  const STEP = 15 * 60 * 1000;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  const snapped = Math.floor(now / STEP) * STEP;
  const pct = e > s ? Math.max(0, Math.min(100, Math.round(((snapped - s) / (e - s)) * 100))) : 100;
  const left = Math.max(0, e - now);
  const d = Math.floor(left / 86400000);
  const h = Math.floor((left % 86400000) / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  const leftText = left <= 0 ? "¡Es la hora!" : d > 0 ? `faltan ${d} d ${h} h` : h > 0 ? `faltan ${h} h ${m} min` : `faltan ${m} min`;
  return (
    <div>
      <div className="w-full h-4 rounded-full bg-hover overflow-hidden ring-1 ring-line">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500 transition-[width] duration-700 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted">
        <span>⏱ Se sortea el {new Date(e).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}</span>
        <b className="text-fg">{leftText}</b>
      </div>
    </div>
  );
}

/* ======================= Media helpers (YouTube) ======================= */

/** Extrae videoId de varios formatos: watch?v=, youtu.be/, /embed/, /shorts/, /live/ */
function extractYouTubeId(url = "") {
  try {
    const s = String(url || "").trim();
    if (!s) return null;

    const pathId = s.match(/youtube\.com\/(?:shorts|live)\/([a-zA-Z0-9_-]{6,})/i);
    if (pathId) return pathId[1];

    const yb = s.match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/i);
    if (yb) return yb[1];

    const v = s.match(/[?&]v=([a-zA-Z0-9_-]{6,})/i);
    if (v) return v[1];

    const em = s.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{6,})/i);
    if (em) return em[1];

    return null;
  } catch {
    return null;
  }
}

/** Video del sorteo: YouTube, Instagram, TikTok o Facebook */
function getRaffleVideo(raffle) {
  const cands = [raffle?.youtubeUrl, raffle?.youtubeLink, raffle?.youtube, raffle?.videoUrl, raffle?.media?.youtube].filter(Boolean);
  for (const c of cands) {
    const v = parseVideoUrl(c);
    if (v && !v.error) return v;
  }
  return null;
}

/** Obtiene URL embebible si el raffle trae un link de YouTube válido */
function getRaffleYouTubeEmbed(raffle) {
  const candidates = [
    raffle?.youtubeUrl,   // <— este es el que envía tu formulario
    raffle?.youtubeLink,
    raffle?.videoUrl,
    raffle?.video,
    raffle?.media?.youtube,
  ].filter(Boolean);

  for (const c of candidates) {
    const id = extractYouTubeId(c);
    if (id) return `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1`;
  }
  return null;
}

function getYouTubeIdFromEmbed(embedUrl = "") {
  // Ej: https://www.youtube.com/embed/VIDEOID?rel=0...
  const m = String(embedUrl || "").match(/\/embed\/([A-Za-z0-9_-]{6,})(?:\?|$)/);
  return m ? m[1] : null;
}

/* ======================= MediaCarousel ======================= */

function MediaCarousel({ imageUrl, video, title = "Sorteo" }) {
  const youtubeEmbedUrl = video?.embed || null;
  const slides = useMemo(() => {
    const arr = [];
    if (imageUrl) arr.push({ type: "image", src: imageUrl });
    if (youtubeEmbedUrl) arr.push({ type: "video", src: youtubeEmbedUrl });
    return arr;
  }, [imageUrl, youtubeEmbedUrl]);

  const [idx, setIdx] = useState(0);
  const total = slides.length;
  // Instagram no es solo el video: trae encabezado y pie. Su iframe avisa el alto que necesita (MEASURE)
  // y lo mostramos completo en vez de meterlo en el recuadro 4:3, donde quedaba cortado.
  const isIg = video?.provider === "instagram";
  const [igH, setIgH] = useState(0);
  useEffect(() => {
    if (!isIg) return;
    const onMsg = (e) => {
      if (!/^https:\/\/(www\.)?instagram\.com$/.test(e.origin)) return;
      try {
        const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        const h = Number(d?.details?.height);
        if (d?.type === "MEASURE" && h > 100 && h < 3000) setIgH(Math.round(h));
      } catch {}
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [isIg]);

  useEffect(() => {
    if (idx >= total) setIdx(0);
  }, [total, idx]);

  if (total === 0) {
    return <div className="w-full aspect-[16/9] md:aspect-[4/3] rounded-xl bg-hover border border-line" />;
  }

  const current = slides[idx];
  const ytThumb =
    video?.provider === "youtube" && getYouTubeIdFromEmbed(youtubeEmbedUrl)
      ? `https://img.youtube.com/vi/${getYouTubeIdFromEmbed(youtubeEmbedUrl)}/hqdefault.jpg`
      : null;

  // El video arranca solo (sin sonido: los navegadores no dejan reproducir con sonido sin un toque)
  const autoplaySrc = (src) =>
    video?.provider === "youtube" ? `${src}${src.includes("?") ? "&" : "?"}autoplay=1&mute=1&playsinline=1` : src;
  const videoIdx = slides.findIndex((x) => x.type === "video");

  return (
    <div className="relative flex flex-col h-full">
      {/* Misma forma (4:3) que el encuadre al crear el sorteo, la portada y las tarjetas */}
      <div
        className={`relative w-full overflow-hidden bg-black/20 ${current.type === "video" && isIg ? "flex justify-center bg-white" : "aspect-[4/3]"}`}
      >
        {current.type === "image" ? (
          <>
            <FitImage src={current.src} alt={title || "Sorteo"} eager />
            {/* Zonas de toque (solo en imagen) */}
            {total > 1 && (
              <>
                <button
                  aria-label="Anterior"
                  onClick={() => setIdx((p) => (p - 1 + total) % total)}
                  className="absolute inset-y-0 left-0 w-2/5 md:w-1/3 cursor-pointer"
                  style={{ background: "linear-gradient(to right, rgba(0,0,0,.1), transparent)" }}
                  title="Anterior"
                />
                <button
                  aria-label="Siguiente"
                  onClick={() => setIdx((p) => (p + 1) % total)}
                  className="absolute inset-y-0 right-0 w-2/5 md:w-1/3 cursor-pointer"
                  style={{ background: "linear-gradient(to left, rgba(0,0,0,.08), transparent)" }}
                  title="Siguiente"
                />
              </>
            )}
          </>
        ) : (
          <iframe
            key={current.src}
            src={autoplaySrc(current.src)}
            title={title || "Video del sorteo"}
            className={
              isIg
                ? "block w-full max-w-[400px] bg-white"
                : video?.vertical
                  ? "absolute inset-y-0 left-1/2 h-full -translate-x-1/2 aspect-[9/16] bg-black"
                  : "w-full h-full"
            }
            style={isIg ? { height: igH || 640 } : undefined}
            scrolling="no"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        )}
        {/* Aviso de video: con solo pasar el mouse (o tocarlo) arranca */}
        {current.type === "image" && videoIdx >= 0 && (
          <button
            type="button"
            onClick={() => setIdx(videoIdx)}
            onMouseEnter={() => setIdx(videoIdx)}
            className="absolute bottom-3 left-3 z-10 inline-flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-sm hover:bg-black/75"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px]">▶</span>
            Ver video
          </button>
        )}
        {/* Flechas visibles */}
        {total > 1 && (
          <>
            <button
              aria-label="Anterior"
              onClick={() => setIdx((p) => (p - 1 + total) % total)}
              className="absolute top-1/2 -translate-y-1/2 left-0 z-10 px-2 py-6 flex items-center justify-center"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-black/45 text-white text-xl leading-none backdrop-blur-sm hover:bg-black/60 transition">‹</span>
            </button>
            <button
              aria-label="Siguiente"
              onClick={() => setIdx((p) => (p + 1) % total)}
              className="absolute top-1/2 -translate-y-1/2 right-0 z-10 px-2 py-6 flex items-center justify-center"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-black/45 text-white text-xl leading-none backdrop-blur-sm hover:bg-black/60 transition">›</span>
            </button>
          </>
        )}
      </div>

      {/* Miniaturas */}
      {total > 1 && (
        <div className="hidden md:flex items-center gap-2 p-2">
          {slides.map((s, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              onMouseEnter={() => s.type === "video" && setIdx(i)}
              className={`border rounded-lg overflow-hidden bg-hover hover:bg-hover transition
                          ${i === idx ? "ring-2 ring-violet-500" : "ring-1 ring-line opacity-80 hover:opacity-100"}`}
              style={{ width: 56, height: 40 }}
              title={s.type === "image" ? "Imagen" : "Video"}
            >
              {s.type === "image" ? (
                <div className="relative w-full h-full">
                  <Image
                    src={s.src}
                    alt={title || "Miniatura"}
                    fill
                    className="object-cover"
                    loader={({ src }) => src}
                    unoptimized
                  />
                </div>
              ) : ytThumb ? (
                <div className="relative w-full h-full">
                  <Image
                    src={ytThumb}
                    alt="Video"
                    fill
                    className="object-cover"
                    loader={({ src }) => src}
                    unoptimized
                  />
                  <div className="absolute inset-0 grid place-items-center">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-black/60 text-white text-xs">
                      ▶
                    </span>
                  </div>
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-black text-[9px] font-semibold text-white">
                  ▶<span className="opacity-80">{video?.label}</span>
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ======================= Reusables ======================= */

/* Fila desplegable (Descripción, Participantes, Cómo se elige) */
function AccordionRow({ id, icon, title, open, onToggle, children }) {
  return (
    <section id={id} className="scroll-mt-24">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-4 py-4 text-left text-fg">
        <span className="shrink-0 text-fg/80">{icon}</span>
        <span className="flex-1 text-lg font-semibold">{title}</span>
        <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
      {open && <div className="pb-5">{children}</div>}
    </section>
  );
}
const icoProps = { viewBox: "0 0 24 24", className: "h-7 w-7", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" };
const IcoBox = () => (
  <svg {...icoProps}><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8M7.5 5.5l9 5" /></svg>
);
const IcoPeople = () => (
  <svg {...icoProps}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5" /><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.8c2 .7 3.3 2.5 3.5 5.2" /></svg>
);
const IcoTrophy = () => (
  <svg {...icoProps}><path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4" /></svg>
);

function FadeIn({ children, delay = 0, duration = 300, className = "" }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return (
    <div
      className={className}
      style={{
        opacity: show ? 1 : 0,
        transform: show ? "translateY(0px)" : "translateY(8px)",
        transition: `opacity ${duration}ms ease, transform ${duration}ms ease`,
      }}
    >
      {children}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-xl p-2 ring-1 ring-line">
      <div className="w-full aspect-square rounded-lg bg-hover animate-pulse" />
      <div className="mt-2 h-3 rounded bg-hover animate-pulse" />
    </div>
  );
}

/* ======================= Page ======================= */

export default function SorteoPage() {
  const { id } = useParams();
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [raffle, setRaffle] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [participantsLoading, setParticipantsLoading] = useState(false);
  const [error, setError] = useState(null);

  const [showParticipateModal, setShowParticipateModal] = useState(false);
  const [wantCount, setWantCount] = useState(1);
  const [myAvailable, setMyAvailable] = useState(null); // tickets libres del usuario

  useEffect(() => {
    if (!session?.user?.id) return;
    let alive = true;
    fetch("/api/tickets/my", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d?.tickets) ? d.tickets : Array.isArray(d?.data) ? d.data : Array.isArray(d) ? d : [];
        if (alive) setMyAvailable(orderFreeChances(list).length);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [session?.user?.id, showParticipateModal]);
  const [userParticipation, setUserParticipation] = useState(null);

  const [descOpen, setDescOpen] = useState(false);
  const [ticketIdx, setTicketIdx] = useState({});

  // Control de tabs y resaltados
  const [openSec, setOpenSec] = useState({ desc: false, parts: false, how: false });
  const [toolsOpen, setToolsOpen] = useState(false);
  const [focusWinner, setFocusWinner] = useState(false);
  const [highlightKey, setHighlightKey] = useState(null);
  const [tempGlowId, setTempGlowId] = useState(null);
  const winnerCardRef = useRef(null);

  // Barra de participar en mobile: siempre visible (antes se escondía al bajar y parecía que desaparecía)
  const showSticky = true;

  /* =================== Carga base =================== */

  // silent: actualización en segundo plano (sin spinner y sin vaciar la lista si falla)
  const loadParticipants = useCallback(
    async (raffleId = id, { silent = false } = {}) => {
      if (!raffleId) return;
      try {
        if (!silent) setParticipantsLoading(true);
        const res = await fetch(`/api/raffles/${raffleId}/progress`, {
          cache: "no-store",
          credentials: "include",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!silent) setParticipants([]);
          return;
        }
        const { list } = extractProgressPayload(data);
        setParticipants(list);

        // Mantener al día el estado del sorteo (cupo lleno, horario, ganador)
        setRaffle((prev) => {
          if (!prev) return prev;
          const next = {
            status: data?.status ?? prev.status,
            drawAt: data?.drawAt ?? prev.drawAt,
            drawnAt: data?.drawnAt ?? prev.drawnAt,
            winnerParticipationId: data?.winnerParticipationId ?? prev.winnerParticipationId,
          };
          const changed = Object.keys(next).some((k) => String(next[k] ?? "") !== String(prev[k] ?? ""));
          return changed ? { ...prev, ...next } : prev;
        });
      } catch {
        if (!silent) setParticipants([]);
      } finally {
        if (!silent) setTimeout(() => setParticipantsLoading(false), 250);
      }
    },
    [id]
  );

  const checkUserParticipation = useCallback(
    async (raffleId) => {
      if (!session?.user?.email || !raffleId) return;
      try {
        const res = await fetch("/api/tickets/my", {
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const list = Array.isArray(data) ? data : data.tickets || data.data || [];
        const participation = list.find(
          (t) =>
            t.raffleId === raffleId &&
            (t.status === "IN_RAFFLE" || t.status === "ACTIVE")
        );
        setUserParticipation(participation || null);
      } catch {}
    },
    [session?.user?.email]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/raffles/${id}`, {
          cache: "no-store",
          credentials: "include",
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 404) throw new Error("Sorteo no encontrado");
          if (res.status >= 500) throw new Error("Error del servidor");
        }

        const raffleObj = json?.raffle ?? json;
        const merged = { ...raffleObj };

        if (!mounted) return;
        setRaffle(merged);

        await loadParticipants(merged?.id || id);
        if (session) checkUserParticipation(merged?.id || id);
      } catch (e) {
        if (mounted) setError(e.message || "Error al cargar el sorteo");
      } finally {
        setTimeout(() => mounted && setLoading(false), 400);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [id, session, loadParticipants, checkUserParticipation]);

  // Contador en vivo: cada 5 s mientras la pestaña está visible, y al volver a ella.
  // Se detiene solo cuando el sorteo termina.
  useEffect(() => {
    if (!raffle?.id) return;
    const ok = ["ACTIVE", "PUBLISHED", "READY_TO_DRAW", "READY_TO_FINISH"];
    if (!ok.includes(raffle.status)) return;
    const refresh = () => {
      if (document.visibilityState === "visible") loadParticipants(raffle.id, { silent: true });
    };
    const t = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [raffle?.id, raffle?.status, loadParticipants]);

  // Leer ?tab y ?highlight
  useEffect(() => {
    const t = (searchParams.get("tab") || "").toLowerCase();
    if (t === "detalles") setOpenSec((s) => ({ ...s, desc: true }));
    if (t === "resultado") {
      setOpenSec((s) => ({ ...s, parts: true }));
      setFocusWinner(true);
    }
    const hl = (searchParams.get("highlight") || "").trim();
    if (hl) setHighlightKey(hl.toLowerCase());
  }, [searchParams]);

  /* =================== Estado derivado =================== */

  const isOwner = session?.user?.id === raffle?.ownerId;
  const descText = stripAutoLines(raffle?.description || "");
  const isExpired = raffle?.endsAt ? new Date() > new Date(raffle.endsAt) : false;

  const canPurchase =
    !!raffle &&
    !isExpired &&
    (raffle.status === "ACTIVE" || raffle.status === "PUBLISHED") &&
    (raffle.listingStatus ?? "APPROVED") === "APPROVED" &&
    raffle.publishedAt;
  const inReview = !!raffle && raffle.listingStatus && raffle.listingStatus !== "APPROVED";
  const canParticipate = canPurchase && !isOwner;

  const participationsCount = useMemo(() => {
    if (participants.length) return participants.length;
    return (
      pickNumber(
        raffle?.stats?.participationsCount,
        raffle?.stats?.totalParticipations,
        raffle?._count?.participations
      ) ?? 0
    );
  }, [participants.length, raffle?.stats, raffle?._count]);

  const maxParticipants = useMemo(() => {
    return (
      pickNumber(
        raffle?.stats?.maxParticipants,
        raffle?.maxParticipants,
        raffle?.stats?.capacity,
        raffle?.capacity
      ) ?? null
    );
  }, [raffle?.stats, raffle?.maxParticipants, raffle?.capacity]);

  const isFull = maxParticipants && participationsCount >= maxParticipants;

  const groupedParticipants = useMemo(
    () => groupParticipants(participants),
    [participants]
  );
  const uniqueParticipantsCount = groupedParticipants.length;

  const remaining = useMemo(() => {
    if (!maxParticipants && maxParticipants !== 0) return null;
    return Math.max(0, maxParticipants - participationsCount);
  }, [maxParticipants, participationsCount]);

  const showAlmostFull =
    typeof remaining === "number" &&
    maxParticipants &&
    remaining > 0 &&
    remaining <= Math.ceil(maxParticipants * 0.25);

  const [isPowerAdmin, setIsPowerAdmin] = useState(() => {
    const role = String(session?.user?.role || "").toUpperCase();
    return role === "SUPERADMIN" || role === "SUPER_ADMIN" || role === "ADMIN";
  });

  useEffect(() => {
    (async () => {
      try {
        const currentRole = String(session?.user?.role || "").toUpperCase();
        if (currentRole) {
          setIsPowerAdmin(
            currentRole === "SUPERADMIN" ||
              currentRole === "SUPER_ADMIN" ||
              currentRole === "ADMIN"
          );
          return;
        }
        const res = await fetch("/api/users/me", { credentials: "include" });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const r = String(data?.role || "").toUpperCase();
        setIsPowerAdmin(r === "SUPERADMIN" || r === "SUPER_ADMIN" || r === "ADMIN");
      } catch {}
    })();
  }, [session?.user?.role]);

  const isSuperAdminUser = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const [deletingRaffle, setDeletingRaffle] = useState(false);
  async function superDeleteRaffle() {
    const n = participationsCount ?? 0;
    const warn = n > 0
      ? `Este sorteo tiene ${n} participación(es). Borrarlo no devuelve plata automáticamente.\n\n`
      : "";
    const typed = window.prompt(`${warn}Para eliminar definitivamente "${raffle?.title}", escribí ELIMINAR`);
    if (typed !== "ELIMINAR") return;
    setDeletingRaffle(true);
    try {
      const res = await fetch(`/api/raffles/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "No se pudo eliminar");
      router.push("/sorteos");
    } catch (e) {
      alert(e.message);
      setDeletingRaffle(false);
    }
  }

  const noWinnerYet = !raffle?.drawnAt && !raffle?.winnerParticipationId;
  // El sorteo es automático: cuando el cupo se completa queda programado y se hace solo.
  const showLiveLink = raffle?.status === "READY_TO_DRAW" && noWinnerYet;


  const winnerParticipation = useMemo(
    () => participants.find((p) => p.isWinner) || null,
    [participants]
  );

  const isUserWinner = useMemo(() => {
    if (!winnerParticipation || !session?.user?.id) return false;
    return (
      winnerParticipation.user?.id === session.user.id ||
      winnerParticipation.userId === session.user.id
    );
  }, [winnerParticipation, session?.user?.id]);

  useEffect(() => {
    if (!focusWinner) return;
    if (participantsLoading) return;
    if (!winnerParticipation) return;
    const el = winnerCardRef.current || document.querySelector('[data-winner-card="true"]');
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const idAttr = el.getAttribute("id") || "winner-card";
      setTempGlowId(idAttr);
      setTimeout(() => setTempGlowId(null), 3000);
    }
    setFocusWinner(false);
  }, [focusWinner, winnerParticipation, participantsLoading]);

  useEffect(() => {
    if (!highlightKey || groupedParticipants.length === 0) return;
    const idx = groupedParticipants.findIndex((g) =>
      g.tickets.some((t) => String(t.code || "").toLowerCase().includes(highlightKey)) ||
      String(g.userId || g.key || "").toLowerCase() === highlightKey
    );
    if (idx >= 0) {
      setOpenSec((s) => ({ ...s, parts: true }));
      const el = document.getElementById(`p-${idx}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setTempGlowId(el.id);
        setTimeout(() => setTempGlowId(null), 3000);
      }
    }
  }, [highlightKey, groupedParticipants]);

  const getOwnerImage = () => {
    if (raffle?.ownerImage) return raffle.ownerImage;
    if (raffle?.owner?.image) return raffle.owner.image;
    return "/favicon.ico";
  };

  // Al abrir el sorteo, empezar siempre arriba (con la foto), salvo que el link pida otra parte
  const scrolledTop = useRef(false);
  useEffect(() => {
    if (scrolledTop.current || !raffle) return;
    scrolledTop.current = true;
    if (typeof window === "undefined" || window.location.hash) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("tab") || sp.get("highlight")) return;
    window.scrollTo(0, 0);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  }, [raffle]);

  const { minTicketsRequired, minTicketsIsMandatory } = useMemo(() => {
    const fieldMin = Number(raffle?.minTicketsPerParticipant);
    const fieldMandatory = Boolean(raffle?.minTicketsIsMandatory);
    if (Number.isFinite(fieldMin) && fieldMin >= 1) {
      return { minTicketsRequired: fieldMin, minTicketsIsMandatory: fieldMandatory };
    }
    const parsed = parseMinFromDescription(raffle?.description || "");
    return { minTicketsRequired: parsed.min, minTicketsIsMandatory: parsed.mandatory };
  }, [
    raffle?.minTicketsPerParticipant,
    raffle?.minTicketsIsMandatory,
    raffle?.description,
  ]);

  // La cantidad arranca en lo sugerido u obligatorio, si tiene esas chances
  const presetCount = useRef(false);
  useEffect(() => {
    if (presetCount.current || myAvailable == null) return;
    presetCount.current = true;
    if (minTicketsRequired > 1 && myAvailable > 0) setWantCount(Math.min(minTicketsRequired, myAvailable));
  }, [myAvailable, minTicketsRequired]);

  const showRequiredCount =
    !!minTicketsIsMandatory && Number.isFinite(minTicketsRequired) && minTicketsRequired >= 1;

  const showSuggestedCount =
    !minTicketsIsMandatory && Number.isFinite(minTicketsRequired) && minTicketsRequired > 1;

  const handleParticipationSuccess = async (payload) => {
    const successes = Array.isArray(payload?.successes) ? payload.successes : [];
    setShowParticipateModal(false);
    if (successes.length > 0) {
      setUserParticipation((prev) => ({
        ...(prev || {}),
        raffleId: id,
        ticketCode:
          successes[0]?.data?.ticketCode ||
          successes[0]?.ticketId?.slice?.(-6) ||
          prev?.ticketCode,
        status: "IN_RAFFLE",
      }));
    }
    await loadParticipants(id);
    try {
      const res = await fetch(`/api/raffles/${id}`, {
        cache: "no-store",
        credentials: "include",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const raffleObj = json?.raffle ?? json;
        setRaffle((r) => ({ ...(r || {}), ...(raffleObj || {}) }));
      }
    } catch {}
  };

  const [reportOpen, setReportOpen] = useState(false);
  const [reportCat, setReportCat] = useState("fraude");
  const [reportMsg, setReportMsg] = useState("");
  const [reportState, setReportState] = useState(null); // null | "sending" | "sent" | {error}
  const sendReport = async () => {
    if (!session) {
      signIn(undefined, { callbackUrl: typeof window !== "undefined" ? window.location.href : `/sorteo/${id}` });
      return;
    }
    setReportState("sending");
    try {
      const res = await fetch(`/api/raffles/${id}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ category: reportCat, message: reportMsg }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo enviar");
      setReportState("sent");
      setReportMsg("");
    } catch (e) {
      setReportState({ error: e.message });
    }
  };

  const changeTicket = (key, dir, total) => {
    if (!total || total <= 1) return;
    setTicketIdx((prev) => {
      const curr = prev[key] ?? 0;
      const next = ((curr + dir) % total + total) % total;
      return { ...prev, [key]: next };
    });
  };

  // El sorteo lo ejecuta el servidor al vencer la cuenta regresiva (ver draw.service).

  /* ======================= UI ======================= */

  const TABS = ["Participantes", "Detalles"];

  // Título embellecido
  const prettyTitle = useMemo(() => beautifyTitle(raffle?.title || ""), [raffle?.title]);

  // Participar (lo usan el botón y el título)
  const participateAction = () =>
    session
      ? setShowParticipateModal(true)
      : signIn(undefined, { callbackUrl: typeof window !== "undefined" ? window.location.href : `/sorteo/${id}` });
  const titleIsCta = canParticipate && raffle?.status !== "FINISHED" && !isFull && !inReview;

  // URL de YouTube embebible (si existe)
  const raffleVideo = useMemo(() => getRaffleVideo(raffle), [raffle]);

  if (loading) {
    return (
      <div className="min-h-screen bg-app app-glow pt-10">
        <div className="container mx-auto px-4 py-6">
          <div className="animate-pulse max-w-6xl mx-auto">
            <div className="h-6 bg-black/10 dark:bg-white/20 rounded w-1/4 mb-4"></div>
            <div className="h-8 bg-black/10 dark:bg-white/20 rounded w-1/2 mb-6"></div>
            <div className="grid grid-cols-12 gap-6">
              <div className="col-span-12 lg:col-span-6 h-64 bg-hover rounded-2xl"></div>
              <div className="col-span-12 lg:col-span-6 h-64 bg-hover rounded-2xl"></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !raffle) {
    return (
      <div className="min-h-screen bg-app app-glow pt-10">
        <div className="container mx-auto px-4 py-8">
          <div className="max-w-md mx-auto border rounded-2xl p-8 text-center bg-red-500/20 border-red-500/50">
            <div className="text-5xl mb-4">❌</div>
            <h1 className="text-xl font-bold text-fg mb-4">Sorteo no encontrado</h1>
            <p className="text-muted mb-6 text-sm">
              {error || "No se pudo cargar la información del sorteo"}
            </p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-purple-500 hover:bg-purple-600 text-white text-sm rounded-lg transition-colors"
              >
                Reintentar
              </button>
              <Link
                href="/sorteos"
                className="inline-block px-4 py-2 bg-black/10 dark:bg-white/20 hover:bg-white/30 text-fg text-sm rounded-lg transition-colors"
              >
                Ir a sorteos
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Estado en una línea: punto de color + texto concreto
  const statusInfo = (() => {
    const st = String(raffle?.status || "");
    if (st === "CANCELLED") return { dot: "bg-rose-500", text: "Venció sin completarse · chances devueltas" };
    if (st === "FINISHED" || st === "COMPLETED") return { dot: "bg-fuchsia-500", text: "Sorteo realizado" };
    if (st === "READY_TO_DRAW" || st === "READY_TO_FINISH" || isFull) return { dot: "bg-amber-500", text: "Cupo completo · se está sorteando" };
    if (st === "ACTIVE" || st === "PUBLISHED")
      return { dot: "bg-emerald-500", pulse: true, text: typeof remaining === "number" ? `Abierto · quedan ${remaining} chances` : "Abierto" };
    return { dot: "bg-gray-400", text: st };
  })();
  const statusLine = (
    <span className="inline-flex items-center gap-2 text-sm font-semibold text-fg">
      <span className="relative flex h-2.5 w-2.5">
        {statusInfo.pulse && <span className={`absolute inline-flex h-full w-full rounded-full ${statusInfo.dot} opacity-60 animate-ping`} />}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${statusInfo.dot}`} />
      </span>
      {statusInfo.text}
    </span>
  );

  // 🔁 Sorteo en loop
  const loopPill = raffle?.loopTotal > 1 ? (
    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-cyan-500/25 text-cyan-900 dark:text-cyan-100">
      🔁 Vuelta {raffle.loopIndex || 1} de {raffle.loopTotal}
    </span>
  ) : null;

  const winnerParticipationObj = winnerParticipation;
  const winnerBlock =
    raffle?.status === "FINISHED" && winnerParticipationObj ? (
      <div className="bg-amber-500/20 border border-amber-500/40 rounded-lg px-2 py-1 text-center">
        <p className="text-fg text-xs font-semibold flex items-center justify-center gap-1">
          <span>🏆</span> Ganador: {winnerParticipationObj.user?.name || "Usuario"}{" "}
          <span className="font-mono">
            #
            {winnerParticipationObj.ticket?.code ||
              winnerParticipationObj.ticketCode ||
              winnerParticipationObj.id?.slice(0, 6)}
          </span>
        </p>
      </div>
    ) : null;

  const pct =
    maxParticipants && maxParticipants > 0
      ? Math.min(100, Math.round((participationsCount / maxParticipants) * 100))
      : null;

  const canViewResults =
    raffle?.status === "READY_TO_DRAW" ||
    raffle?.status === "READY_TO_FINISH" ||
    raffle?.status === "FINISHED";

  const pctFine = maxParticipants ? Math.min(100, (participationsCount / maxParticipants) * 100) : null;
  const pctLabel = pctFine === null ? null : `${pctFine.toFixed(1).replace(".", ",")}%`;
  const canJoinNow = canParticipate && raffle?.status !== "FINISHED" && !isFull && !inReview;
  const toggleSec = (k) => setOpenSec((s) => ({ ...s, [k]: !s[k] }));
  const openAndGo = (k) => {
    setOpenSec((s) => ({ ...s, [k]: true }));
    setTimeout(() => document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  return (
    <div className="min-h-screen bg-app pt-2 pb-28 lg:pb-12">
      <div className="mx-auto max-w-6xl px-4 py-3">
        {/* Barra superior: volver + compartir + herramientas */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link href="/sorteos" className="inline-flex items-center gap-2 text-sm font-medium text-fg hover:opacity-80">
            <span aria-hidden className="text-lg leading-none">←</span> Volver a sorteos
          </Link>
          <div className="flex items-center gap-1">
            <ShareButton raffle={raffle} variant="ghost" size="md" className="font-medium" label="Compartir" />
            {(canViewResults || isOwner || isSuperAdminUser || !isOwner) && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setToolsOpen((v) => !v)}
                  className="ml-1 grid h-10 w-10 place-items-center rounded-full text-xl font-bold text-fg hover:bg-hover"
                  aria-label="Más opciones"
                  aria-expanded={toolsOpen}
                >
                  ⋯
                </button>
                {toolsOpen && (
                  <div className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-xl bg-card py-1 text-sm shadow-xl ring-1 ring-line" onClick={() => setToolsOpen(false)}>
                    {canViewResults && (
                      <button onClick={() => router.push(`/sorteo/${id}/en-vivo`)} className="block w-full px-4 py-2.5 text-left hover:bg-hover">🎥 Ver resultados</button>
                    )}
                    {session?.user?.id === raffle?.ownerId && (
                      <Link href={`/admin/raffles/${id}`} className="block px-4 py-2.5 hover:bg-hover">✏️ Editar sorteo</Link>
                    )}
                    {isSuperAdminUser && (
                      <button
                        onClick={async () => {
                          const on = !raffle?.featured;
                          const r = await fetch(`/api/raffles/${id}/feature`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ featured: on }),
                          });
                          if (r.ok) setRaffle((prev) => (prev ? { ...prev, featured: on } : prev));
                        }}
                        className="block w-full px-4 py-2.5 text-left hover:bg-hover"
                      >
                        {raffle?.featured ? "⭐ Quitar de destacado" : "☆ Destacar en inicio"}
                      </button>
                    )}
                    {isSuperAdminUser && (
                      <button onClick={superDeleteRaffle} disabled={deletingRaffle} className="block w-full px-4 py-2.5 text-left text-rose-700 hover:bg-hover disabled:opacity-50 dark:text-rose-300">
                        {deletingRaffle ? "Eliminando…" : "🗑 Eliminar sorteo"}
                      </button>
                    )}
                    {!isSuperAdminUser && !isOwner && (
                      <button
                        onClick={() => {
                          setReportOpen(true);
                          setReportState(null);
                          openAndGo("desc");
                        }}
                        className="block w-full px-4 py-2.5 text-left text-muted hover:bg-hover"
                      >
                        🚩 Reportar un problema
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Banner ganador propio */}
        {focusWinner && isUserWinner && (
          <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-sm text-emerald-900 dark:text-emerald-100">
            🎉 <b>¡Felicidades!</b> Este sorteo te tiene como ganador/a. Abajo, en Participantes, está tu tarjeta.
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
          {/* Izquierda: imagen / video */}
          <div className="min-w-0">
            <div className="overflow-hidden rounded-3xl bg-white ring-1 ring-line shadow-sm">
              <MediaCarousel imageUrl={raffle?.imageUrl || null} video={raffleVideo} title={raffle?.title || "Sorteo"} />
            </div>
          </div>

          {/* Derecha */}
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-fg md:text-5xl" title={raffle?.title || ""}>
              {prettyTitle}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              {raffle?.owner?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={raffle.owner.image} alt="" className="h-12 w-12 rounded-full bg-white object-contain ring-1 ring-line" />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-orange-500 text-sm font-bold text-white">{initials(raffle?.owner?.name || "R")}</span>
              )}
              <span className="text-lg text-fg">
                Organiza <b className="font-bold">{raffle?.owner?.name || "un organizador"}</b>
              </span>
              {raffle?.owner?.role === "SUPERADMIN" || raffle?.owner?.verified ? <VerifiedBadge compact /> : null}
              {raffle?.owner?.role !== "SUPERADMIN" && raffle?.ownerReputation?.hasReputation ? (
                <span className="rounded-full bg-hover px-2 py-0.5 text-xs font-semibold text-fg/80">✓ {raffle.ownerReputation.label}</span>
              ) : null}
            </div>

            {/* Estado + progreso + participar */}
            <div className="mt-5 border-t border-line pt-5 md:rounded-2xl md:border-0 md:bg-card md:p-5 md:ring-1 md:ring-line md:shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2.5 text-xl font-bold text-fg">
                    <span className="relative flex h-3 w-3">
                      {statusInfo.pulse && <span className={`absolute inline-flex h-full w-full rounded-full ${statusInfo.dot} opacity-60 animate-ping`} />}
                      <span className={`relative inline-flex h-3 w-3 rounded-full ${statusInfo.dot}`} />
                    </span>
                    {String(statusInfo.text || "").split(" · ")[0]}
                  </span>
                  {loopPill}
                </div>
                <span className="text-lg text-fg tabular-nums">
                  <b className="font-bold">{participationsCount}</b>
                  {maxParticipants ? <> de {maxParticipants}</> : null} chances
                </span>
              </div>

              {winnerBlock && <div className="mt-3">{winnerBlock}</div>}

              {inReview && (
                <div className="mt-4 rounded-xl border border-amber-300/50 bg-amber-400/15 p-3 text-sm text-amber-900 dark:text-amber-100">
                  {raffle.listingStatus === "REJECTED"
                    ? <>❌ Este sorteo fue rechazado{raffle.listingReason ? `: ${raffle.listingReason}` : ""}.</>
                    : <>🕵️ <b>En revisión.</b> Todavía no acepta participaciones: un administrador tiene que aprobarlo.</>}
                </div>
              )}

              {raffle?.drawAtDeadline && raffle?.endsAt && ["ACTIVE", "PUBLISHED"].includes(raffle?.status) ? (
                <div className="mt-4">
                  <TimeProgress start={raffle.startsAt || raffle.publishedAt || raffle.createdAt} end={raffle.endsAt} />
                  <p className="mt-2 text-sm text-muted">Se sortea a esa hora con los que haya, aunque no se complete el cupo.</p>
                </div>
              ) : (
                <div className="mt-4">
                  <div className="flex items-center gap-3">
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
                      <div className="h-full min-w-[10px] rounded-full bg-lime-400 transition-[width] duration-700" style={{ width: `${pctFine ?? 0}%` }} />
                    </div>
                    {pctLabel && <span className="hidden text-sm font-bold tabular-nums text-fg md:inline">{pctLabel}</span>}
                  </div>
                  <p className="mt-2 text-sm text-muted">
                    {isFull ? "¡Cupo completo! El sorteo se hace solo." : "Se sortea al completarse el cupo."}
                  </p>
                </div>
              )}

              {canJoinNow ? (
                <>
                  {session && myAvailable > 0 && (
                    <div className="mt-4 hidden items-center justify-between gap-3 border-t border-line pt-4 md:flex">
                      <span className="text-base text-fg">
                        Cantidad de chances
                        <span className="block text-xs text-muted">Tenés {myAvailable} libre{myAvailable === 1 ? "" : "s"}</span>
                      </span>
                      <div className="flex items-center rounded-xl ring-1 ring-line">
                        <button
                          onClick={() => setWantCount((n) => Math.max(1, n - 1))}
                          className="h-11 w-11 rounded-l-xl text-xl text-fg hover:bg-hover disabled:opacity-40"
                          disabled={wantCount <= 1}
                          aria-label="Menos chances"
                        >
                          −
                        </button>
                        <span className="w-12 border-x border-line text-center text-lg font-bold tabular-nums text-fg">{Math.min(wantCount, myAvailable)}</span>
                        <button
                          onClick={() => setWantCount((n) => Math.min(myAvailable, n + 1))}
                          className="h-11 w-11 rounded-r-xl text-xl text-fg hover:bg-hover disabled:opacity-40"
                          disabled={wantCount >= myAvailable}
                          aria-label="Más chances"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}
                  {session && myAvailable === 0 && (
                    <Link href="/marketplace" className="mt-4 block rounded-xl bg-amber-400/15 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-amber-300/40 hover:bg-amber-400/20 dark:text-amber-100">
                      No tenés chances libres. <b>Conseguilas comprando contenido</b> →
                    </Link>
                  )}
                  <button
                    onClick={participateAction}
                    className="mt-4 hidden w-full items-center justify-center gap-2 rounded-2xl bg-lime-400 py-3 text-xl font-extrabold text-slate-950 shadow-sm transition hover:bg-lime-300 active:scale-[.99] lg:flex"
                  >
                    Participar <TicketIcon className="h-6 w-6 -rotate-12" />
                  </button>
                  {showRequiredCount ? (
                    <p className="mt-2 hidden text-center text-xs text-muted md:block">Requiere {minTicketsRequired} chance{minTicketsRequired > 1 ? "s" : ""}</p>
                  ) : showSuggestedCount ? (
                    <p className="mt-2 hidden text-center text-xs text-muted md:block">Sugerido: {minTicketsRequired} chance{minTicketsRequired > 1 ? "s" : ""}</p>
                  ) : null}
                </>
              ) : isOwner && !["FINISHED", "COMPLETED", "CANCELLED"].includes(String(raffle?.status)) && !isFull ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <div>
                    <div className="font-bold text-fg">Es tu sorteo</div>
                    <div className="text-xs text-muted">No podés participar. Compartilo para que se complete el cupo.</div>
                  </div>
                  <ShareButton raffle={raffle} variant="solid" size="md" className="font-semibold ring-1 ring-line" label="Compartir sorteo" />
                </div>
              ) : null}

              {showAlmostFull && (
                <div className="mt-3 rounded-lg bg-amber-400/15 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">🔥 ¡Faltan solo <b>{remaining}</b> chances!</div>
              )}
              {showLiveLink && (
                <Link href={`/sorteo/${id}/en-vivo`} className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
                  🎥 Ver el sorteo en vivo
                </Link>
              )}
            </div>

            {/* Acordeones */}
            <div className="mt-4 divide-y divide-line border-y border-line">
              <AccordionRow id="sec-desc" icon={<IcoBox />} title="Descripción y entrega" open={openSec.desc} onToggle={() => toggleSec("desc")}>
                {raffle?.description && <p className="whitespace-pre-line text-[15px] leading-relaxed text-fg">{descText}</p>}
                <ul className="mt-3 space-y-2 text-sm text-fg">
                  {typeof raffle?.freeShipping === "boolean" && (
                    <li>
                      {raffle.freeShipping ? "🚚 " : "🤝 "}
                      {raffle.prizeCategory === "Servicios"
                        ? "Servicio: día y lugar se coordinan con el organizador"
                        : raffle.freeShipping
                        ? "Envío gratis"
                        : "Entrega a acordar con el organizador"}
                    </li>
                  )}
                  <li>
                    🎲{" "}
                    {raffle?.drawAtDeadline && raffle?.endsAt
                      ? `Se sortea el ${new Date(raffle.endsAt).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}, o antes si se completan las ${maxParticipants} chances`
                      : maxParticipants
                      ? `Se sortea solo al llegar a ${maxParticipants} chances`
                      : "Se sortea solo al completarse"}
                  </li>
                </ul>
                {raffle?.serviceArea && (
                  <div className="mt-3">
                    <ServiceZoneMap area={raffle.serviceArea} />
                  </div>
                )}
                <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-fg md:grid-cols-3">
                {/* Organizador */}
                <div className="bg-hover border border-line rounded-lg p-4 md:col-span-1">
                  <h3 className="text-fg font-semibold mb-3 dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">Organizador</h3>
                  {raffle?.owner ? (
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <Image
                          src={getOwnerImage()}
                          alt={raffle?.owner?.name || "Usuario"}
                          width={44}
                          height={44}
                          className="rounded-full border-2 border-line object-cover"
                          loader={({ src }) => src}
                          unoptimized
                        />
                        {raffle?.owner?.verified && (
                          <div className="absolute -top-1 -right-1 w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center">
                            <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                              <path
                                fillRule="evenodd"
                                d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                clipRule="evenodd"
                              />
                            </svg>
                          </div>
                        )}
                      </div>
                      <div>
                        <p className="text-fg font-semibold text-sm dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">{raffle?.owner?.name}</p>
                        <p className="text-fg text-xs">Verificado: {raffle?.owner?.verified ? "Sí" : "No"}</p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-fg/85">—</p>
                  )}

                  {raffle?.ownerReputation && (
                    <div className="mt-3 rounded-lg bg-black/20 border border-line p-3 space-y-1">
                      <p className="text-fg text-sm font-medium">
                        {raffle.ownerReputation.hasReputation ? "✅ " : "🆕 "}
                        {raffle.ownerReputation.label}
                      </p>
                      {raffle.ownerReputation.lateCount > 0 && (
                        <p className="text-amber-800 dark:text-amber-200 text-xs">
                          ⚠️ {raffle.ownerReputation.lateCount} {raffle.ownerReputation.lateCount === 1 ? "entrega demorada" : "entregas demoradas"} (más de 30 días)
                        </p>
                      )}
                      {!raffle.ownerReputation.hasReputation && (
                        <p className="text-muted text-xs">
                          La reputación aparece después de {raffle.ownerReputation.minDeliveries} premios entregados y confirmados con palabra clave.
                        </p>
                      )}
                    </div>
                  )}

                  {!reportOpen ? (
                    <button
                      onClick={() => { setReportOpen(true); setReportState(null); }}
                      className="mt-4 w-full px-3 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-900 dark:text-red-100 text-sm"
                    >
                      🚩 Denunciar / Reportar problema
                    </button>
                  ) : reportState === "sent" ? (
                    <div className="mt-4 rounded-lg bg-emerald-500/20 border border-emerald-400/40 p-3 text-emerald-900 dark:text-emerald-100 text-sm">
                      ✅ Gracias. Un administrador lo va a revisar.
                    </div>
                  ) : (
                    <div className="mt-4 rounded-lg bg-red-500/10 border border-red-400/30 p-3 space-y-2">
                      <select
                        value={reportCat}
                        onChange={(e) => setReportCat(e.target.value)}
                        className="w-full rounded-lg bg-card border border-line text-fg text-sm px-2 py-1.5"
                      >
                        <option value="fraude">Creo que es una estafa</option>
                        <option value="premio">Problema con el premio</option>
                        <option value="contenido">Contenido inapropiado</option>
                        <option value="tecnico">Algo no funciona</option>
                        <option value="otro">Otro</option>
                      </select>
                      <textarea
                        value={reportMsg}
                        onChange={(e) => setReportMsg(e.target.value)}
                        rows={3}
                        maxLength={2000}
                        placeholder="Contanos qué pasó"
                        className="w-full rounded-lg bg-card border border-line text-fg text-sm px-2 py-1.5 placeholder:text-subtle"
                      />
                      {reportState?.error && <p className="text-xs text-red-800 dark:text-red-200">{reportState.error}</p>}
                      <div className="flex gap-2">
                        <button
                          onClick={sendReport}
                          disabled={reportState === "sending" || reportMsg.trim().length < 5}
                          className="flex-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
                        >
                          {reportState === "sending" ? "Enviando…" : session ? "Enviar" : "Entrar y enviar"}
                        </button>
                        <button
                          onClick={() => setReportOpen(false)}
                          className="px-3 py-1.5 rounded-lg bg-hover hover:bg-hover text-fg text-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Reglas y metadatos */}
                <div className="bg-hover border border-line rounded-lg p-4 md:col-span-2">
                  <h3 className="text-fg font-semibold mb-2 dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">Detalles</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <p>
                        <span className="text-fg">ID:</span>{" "}
                        <span className="font-mono">{raffle?.id}</span>
                      </p>
                      <p className="mt-1">
                        <span className="text-fg">Estado:</span> {raffle?.status}
                      </p>
                      {maxParticipants && (
                        <p className="mt-1">
                          <span className="text-fg">Capacidad (máx. participaciones):</span>{" "}
                          {maxParticipants}
                        </p>
                      )}
                      {typeof raffle?.freeShipping === "boolean" && (
                        <p className="mt-1">
                          <span className="text-fg">Entrega:</span>{" "}
                          {raffle.freeShipping ? "Envío gratis" : "Acordar entrega"}
                        </p>
                      )}
                    </div>
                    <div>
                      {raffle?.publishedAt && (
                        <p className="mt-1">
                          <span className="text-fg">Publicado:</span>{" "}
                          {new Date(raffle.publishedAt).toLocaleString("es-AR")}
                        </p>
                      )}
                      {raffle?.endsAt && (
                        <p className="mt-1">
                          <span className="text-fg">Finaliza:</span>{" "}
                          {new Date(raffle.endsAt).toLocaleString("es-AR")}
                        </p>
                      )}
                      {minTicketsRequired > 1 && (
                        <p className="mt-1">
                          <span className="text-fg">
                            Mínimo {minTicketsIsMandatory ? "obligatorio" : "sugerido"}:
                          </span>{" "}
                          {minTicketsRequired} chance(s)
                        </p>
                      )}
                      {raffle?.prizeCategory && (
                        <p className="mt-1">
                          <span className="text-fg">Categoría:</span>{" "}
                          {raffle.prizeCategory}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
                </div>
              </AccordionRow>

              <AccordionRow
                id="sec-parts"
                icon={<IcoPeople />}
                title={`Participantes${uniqueParticipantsCount ? ` (${uniqueParticipantsCount})` : ""}`}
                open={openSec.parts}
                onToggle={() => {
                  if (!openSec.parts) loadParticipants();
                  toggleSec("parts");
                }}
              >
                {participantsLoading ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-8 gap-3">
                    {Array.from({ length: 12 }).map((_, i) => (
                      <SkeletonCard key={i} />
                    ))}
                  </div>
                ) : groupedParticipants.length > 0 ? (
                  <FadeIn delay={60}>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-7 pt-4 pr-3">
                      {groupedParticipants.map((g, i) => {
                        const total = g.tickets.length;
                        const idx = Math.min(ticketIdx[g.key] ?? 0, Math.max(0, total - 1));
                        const current = g.tickets[idx] || g.tickets[0];
                        const maxTotal = Math.max(...groupedParticipants.map((x) => x.tickets.length));
                        const top = total === maxTotal && total > 1;

                        return (
                          <div
                            key={g.key}
                            id={`p-${i}`}
                            ref={g.isWinner ? winnerCardRef : null}
                            data-winner-card={g.isWinner ? "true" : "false"}
                            className={`participant-card relative rounded-2xl bg-card ring-1 p-4 pt-5 text-center transition hover:bg-white/[0.07] ${
                              g.isWinner ? "ring-amber-300/70 bg-amber-400/10" : "ring-line"
                            } ${
                              tempGlowId === `p-${i}` || (g.isWinner && tempGlowId === "winner-card") ? "ring-2 ring-amber-300 animate-pulse" : ""
                            }`}
                            style={{ animationDelay: `${Math.min(i, 15) * 45}ms` }}
                          >
                            {/* Cantidad de tickets */}
                            <div
                              className={`absolute -top-3 -right-3 min-w-[3.25rem] rounded-xl px-2 py-1.5 text-center shadow-lg ring-1 ${
                                top ? "bg-violet-600 ring-violet-300/60 text-white" : "bg-card ring-line text-fg"
                              }`}
                            >
                              <div className="text-xl font-extrabold leading-none tabular-nums">{total}</div>
                              <div className="text-[10px] opacity-80">{total === 1 ? "chance" : "chances"}</div>
                            </div>

                            <div className="mx-auto h-16 w-16 rounded-full overflow-hidden ring-2 ring-line bg-violet-600/80 flex items-center justify-center">
                              {g.avatar ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={g.avatar} alt={g.name} className="h-full w-full object-cover" />
                              ) : (
                                <span className="text-xl font-bold text-fg">{initials(g.name)}</span>
                              )}
                            </div>

                            <p className="mt-2 text-fg font-bold text-sm truncate" title={g.name}>
                              {g.name}
                            </p>
                            {g.isWinner && <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">🏆 Ganador</p>}

                            <div className="mt-2 flex items-center justify-center gap-1">
                              {total > 1 && (
                                <button
                                  onClick={() => changeTicket(g.key, -1, total)}
                                  className="px-1 text-muted hover:text-fg"
                                  aria-label="Ticket anterior"
                                >
                                  ‹
                                </button>
                              )}
                              <span className="rounded-full bg-hover px-2.5 py-0.5 font-mono text-[11px] text-fg">
                                {current?.code}
                              </span>
                              {total > 1 && (
                                <button
                                  onClick={() => changeTicket(g.key, 1, total)}
                                  className="px-1 text-muted hover:text-fg"
                                  aria-label="Ticket siguiente"
                                >
                                  ›
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </FadeIn>
                ) : (
                  <div className="text-center py-12">
                    <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-card flex items-center justify-center">
                      <svg className="w-6 h-6 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                      </svg>
                    </div>
                    <h4 className="text-fg font-semibold mb-1 text-sm dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">Sin participantes</h4>
                    <p className="text-fg text-xs mb-3 dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">Sé el primero en participar</p>
                    {session && canParticipate && (
                      <>
                        <button
                          onClick={() => setShowParticipateModal(true)}
                          className="inline-flex items-center px-3 py-2 rounded-lg font-extrabold
                                     bg-gradient-to-r from-lime-400 via-lime-500 to-emerald-600
                                     hover:from-lime-500 hover:via-emerald-600 hover:to-emerald-700
                                     text-slate-900 transition-all"
                          aria-label={
                            showRequiredCount
                              ? `Participar, requiere ${minTicketsRequired} chance${minTicketsRequired > 1 ? "s" : ""}`
                              : "Participar"
                          }
                        >
                          <span>Participar</span>
                          <span className="inline-flex items-center ml-1">
                            <TicketIcon className="-rotate-12 w-4 h-4 opacity-95" />
                            {showRequiredCount && (
                              <span className="ml-0.5 font-extrabold">{minTicketsRequired}</span>
                            )}
                          </span>
                        </button>

                        {!showRequiredCount && showSuggestedCount && (
                          <div className="mt-2 mx-auto w-max flex items-center gap-2
                                          px-3 py-2 rounded-lg bg-lime-400/15 ring-1 ring-lime-300/40">
                            <TicketIcon className="-rotate-12 w-4 h-4 text-lime-700 dark:text-lime-300" />
                            <span className="text-lime-900 dark:text-lime-100 text-xs dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">
                              <span className="font-semibold">Sugerido:</span>{" "}
                              <span className="font-extrabold">{minTicketsRequired}</span>{" "}
                              chance{minTicketsRequired > 1 ? "s" : ""}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </AccordionRow>

              <AccordionRow id="sec-how" icon={<IcoTrophy />} title="Cómo se elige al ganador" open={openSec.how} onToggle={() => toggleSec("how")}>
                <div id="como-se-sortea" className="scroll-mt-24">
                  <RaffleVerify raffle={raffle} participants={participants} />
                </div>
              </AccordionRow>
            </div>
          </div>
        </div>

          {/* Sticky action bar (mobile) */}
          <div
            className={`lg:hidden fixed left-0 right-0 z-40 transition-transform duration-200 ${
              showSticky ? "translate-y-0 bottom-0" : "translate-y-[110%] bottom-0"
            }`}
          >
            {session && canParticipate && raffle?.status !== "FINISHED" && !isFull ? (
              <div className="bg-app/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
                <button
                  onClick={participateAction}
                  className="relative flex w-full items-center justify-center gap-2 rounded-2xl bg-lime-400 py-3 text-xl font-extrabold text-slate-950 active:scale-[.99]"
                  aria-label={
                    showRequiredCount
                      ? `Participar, requiere ${minTicketsRequired} chance${minTicketsRequired > 1 ? "s" : ""}`
                      : "Participar"
                  }
                >
                  <span>Participar</span>
                  <span className="inline-flex items-center">
                    <TicketIcon className="-rotate-12 w-6 h-6" />
                    {showRequiredCount && (
                      <span className="ml-1 font-extrabold">{minTicketsRequired}</span>
                    )}
                  </span>
                </button>

              </div>
            ) : !session && canPurchase && !isFull ? (
              <div className="bg-app/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
                <button
                  onClick={() => signIn(undefined, { callbackUrl: typeof window !== "undefined" ? window.location.href : `/sorteo/${id}` })}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-lime-400 py-3 text-xl font-extrabold text-slate-950"
                >
                  Participar <TicketIcon className="h-6 w-6 -rotate-12" />
                </button>
              </div>
            ) : null}
          </div>
      </div>

      {/* Modal de participación */}
      <ParticipateModal
        isOpen={showParticipateModal}
        onClose={() => setShowParticipateModal(false)}
        raffle={raffle}
        onSuccess={handleParticipationSuccess}
        minTicketsRequired={minTicketsRequired}
        minTicketsIsMandatory={minTicketsIsMandatory}
        preselectCount={myAvailable ? Math.min(wantCount, myAvailable) : wantCount}
      />
    </div>
  );
}

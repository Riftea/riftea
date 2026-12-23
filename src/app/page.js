// src/app/page.js — Inicio: propuesta + sorteo destacado (elegido o el más cerca de sortearse)
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import FitImage from "@/components/ui/FitImage";
import { formatARS } from "@/lib/commerce";

const nf = new Intl.NumberFormat("es-AR");

function Ico({ d, className = "w-5 h-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {d}
    </svg>
  );
}
const I = {
  ticket: <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" />,
  users: <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0M16 4a3 3 0 0 1 0 6M21 20a5 5 0 0 0-4-4.9" /></>,
  clock: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="1" /></>,
  sparkle: <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3" /></>,
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1" /><circle cx="15" cy="15" r="1" /><circle cx="15" cy="9" r="1" /><circle cx="9" cy="15" r="1" /></>,
  book: <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7" />,
  trophy: <path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" />,
};

function timeLeft(drawAt) {
  if (!drawAt) return null;
  const ms = new Date(drawAt).getTime() - Date.now();
  if (ms <= 0) return "¡Ahora!";
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function FeaturedCard({ data, loading }) {
  const r = data?.raffle;
  const pct = r?.maxParticipants ? Math.min(100, (r.tickets / r.maxParticipants) * 100) : 0;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!r?.drawAt) return;
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [r?.drawAt]);

  if (loading) return <div className="h-[520px] rounded-3xl bg-card ring-1 ring-line animate-pulse" />;
  if (!r) {
    return (
      <div className="rounded-3xl bg-card ring-1 ring-line p-8 text-center shadow-sm">
        <div className="text-5xl">🎁</div>
        <h3 className="mt-3 text-xl font-bold text-fg">Pronto, el primer gran sorteo</h3>
        <p className="mt-1 text-muted text-sm">Mientras tanto, conseguí tickets con contenido digital.</p>
        <Link href="/marketplace" className="mt-5 inline-block rounded-xl bg-orange-500 px-5 py-3 font-semibold text-white hover:bg-orange-600">
          Explorar marketplace
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-card p-5 sm:p-6 ring-1 ring-line shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl sm:text-2xl font-extrabold text-fg">
          <Ico d={I.ticket} className="w-7 h-7 -rotate-12 text-orange-500" />
          {data.reason === "featured" ? "Sorteo destacado" : "A punto de sortearse"}
        </h2>
        <Link href="/sorteos" className="shrink-0 text-sm font-medium text-orange-600 hover:underline dark:text-orange-400">
          Ver todos ↗
        </Link>
      </div>

      <Link href={`/sorteo/${r.id}`} className="block">
        <div className="relative mt-4 aspect-[16/9] w-full overflow-hidden rounded-2xl bg-white ring-1 ring-line">
          {r.imageUrl ? (
            <FitImage src={r.imageUrl} alt={r.title} eager />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-7xl">🎁</div>
          )}
        </div>
        <h3 className="mt-4 text-2xl sm:text-3xl font-extrabold leading-tight text-fg">{r.title}</h3>
      </Link>

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-fg">
            {nf.format(r.tickets)} de {nf.format(r.maxParticipants || 0)} chances
          </span>
          <span className="font-bold tabular-nums text-fg">{pct.toFixed(1).replace(".", ",")}%</span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div className="h-full min-w-[8px] rounded-full bg-orange-500 transition-[width] duration-1000" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">
          {r.drawAt ? `Cupo completo: se sortea en ${timeLeft(r.drawAt)}` : "Se sortea al completarse el cupo"}
        </p>
      </div>

      <Link
        href={`/sorteo/${r.id}`}
        className="mt-5 flex items-center justify-center gap-2 rounded-2xl py-3.5 text-lg font-bold text-orange-600 ring-2 ring-orange-500 transition hover:bg-orange-500 hover:text-white dark:text-orange-400"
      >
        Ver sorteo <span aria-hidden>→</span>
      </Link>

      <p className="mt-4 flex items-center justify-center gap-1.5 text-sm text-muted">
        <Ico d={I.shield} className="w-5 h-5 text-orange-500" /> Sorteo verificable por cualquiera
      </p>
    </div>
  );
}

function HeroProducts() {
  const [items, setItems] = useState(null);
  const trackRef = useRef(null);
  const pausedRef = useRef(false);
  const [page, setPage] = useState({ at: 0, pages: 1 });

  useEffect(() => {
    let alive = true;
    fetch("/api/products/public?limit=12&type=GAME", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => alive && setItems(Array.isArray(d?.items) ? d.items : []))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, []);

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const w = el.clientWidth || 1;
    setPage({ at: Math.round(el.scrollLeft / w), pages: Math.max(1, Math.ceil((el.scrollWidth - 4) / w)) });
  }, []);

  const go = useCallback((dir) => {
    const el = trackRef.current;
    if (!el) return;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    const start = el.scrollLeft <= 4;
    if (dir > 0 && end) el.scrollTo({ left: 0, behavior: "smooth" });
    else if (dir < 0 && start) el.scrollTo({ left: el.scrollWidth, behavior: "smooth" });
    else el.scrollBy({ left: dir * el.clientWidth, behavior: "smooth" });
  }, []);

  // Pasa solo cada 4 s; se frena mientras el usuario lo toca o tiene el mouse encima
  useEffect(() => {
    if (!items || items.length <= 3) return;
    measure();
    const t = setInterval(() => {
      if (!pausedRef.current && document.visibilityState === "visible") go(1);
    }, 4000);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(t);
      window.removeEventListener("resize", measure);
    };
  }, [items, go, measure]);

  if (items && items.length === 0) return null;
  const list = items || [0, 1, 2].map((i) => ({ id: `s${i}`, sk: 1 }));
  const many = (items?.length || 0) > 3;
  const pause = (v) => () => {
    pausedRef.current = v;
  };

  return (
    <div className="relative mt-6" onMouseEnter={pause(true)} onMouseLeave={pause(false)} onTouchStart={pause(true)} onTouchEnd={() => setTimeout(pause(false), 6000)}>
      <div
        ref={trackRef}
        onScroll={measure}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {list.map((p) =>
          p.sk ? (
            <div key={p.id} className="basis-[calc((100%-1.5rem)/3)] shrink-0 aspect-[2/3] animate-pulse rounded-2xl bg-hover" />
          ) : (
            <Link key={p.id} href={`/marketplace/${p.id}`} className="group basis-[calc((100%-1.5rem)/3)] shrink-0 snap-start min-w-0">
              <div className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-hover shadow-md ring-1 ring-black/5 transition group-hover:shadow-xl">
                {p.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.coverUrl} alt={p.title} className="absolute inset-0 h-full w-full object-cover" loading="lazy" draggable={false} />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-4xl">🎮</div>
                )}
              </div>
              <div className="mt-2 hidden sm:block truncate text-base font-semibold text-fg">{p.title}</div>
              <div className="text-lg sm:text-2xl font-extrabold tabular-nums text-fg">{formatARS(p.priceCents)}</div>
            </Link>
          )
        )}
      </div>

      {many && (
        <>
          <button
            type="button"
            aria-label="Anteriores"
            onClick={() => go(-1)}
            className="absolute left-0 top-[38%] hidden sm:flex -translate-x-1/2 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-full bg-elev text-fg shadow-lg ring-1 ring-line hover:bg-orange-500 hover:text-white"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Siguientes"
            onClick={() => go(1)}
            className="absolute right-0 top-[38%] hidden sm:flex translate-x-1/2 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-full bg-elev text-fg shadow-lg ring-1 ring-line hover:bg-orange-500 hover:text-white"
          >
            ›
          </button>
          <div className="mt-3 flex justify-center gap-1.5">
            {Array.from({ length: page.pages }, (_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Ir a ${i + 1}`}
                onClick={() => trackRef.current?.scrollTo({ left: i * trackRef.current.clientWidth, behavior: "smooth" })}
                className={`h-2 rounded-full transition-all ${i === page.at ? "w-6 bg-orange-500" : "w-2 bg-black/15 dark:bg-white/20"}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function HomePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/raffles/featured", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => alive && setData(j))
        .catch(() => {})
        .finally(() => alive && setLoading(false));
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 20000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  return (
    <div className="min-h-screen bg-app text-fg">
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:pt-12 pb-16">
        <div className="grid items-stretch gap-8 lg:gap-12 lg:grid-cols-[1.25fr_1fr]">
          <div className="home-in flex flex-col justify-between [container-type:inline-size]">
            <div>
            <h1 className="whitespace-nowrap text-[min(10cqw,4.5rem)] font-extrabold leading-[1.05] tracking-tight">
              Jugá, leé y aprendé.
            </h1>
            <p className="mt-2 text-xl sm:text-2xl text-muted">Juegos, libros y actividades digitales.</p>

            </div>
            <HeroProducts />

            <Link
              href="/marketplace"
              className="mt-6 sm:mt-8 flex w-full sm:w-fit items-center justify-center gap-3 rounded-2xl bg-orange-500 px-8 py-4 text-lg sm:text-xl font-bold text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600"
            >
              Explorar marketplace <span aria-hidden>→</span>
            </Link>
          </div>

          <div className="home-in-late">
            <FeaturedCard data={data} loading={loading} />
          </div>
        </div>

        {/* Cómo funciona */}
        <section className="mt-14 sm:mt-20 rounded-3xl bg-card p-6 sm:p-8 ring-1 ring-line">
          <h2 className="text-2xl font-extrabold">Cómo funciona</h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3">
            {[
              ["1", "Comprá contenido", "Elegí un juego, libro o actividad. Te queda en Mis compras al instante."],
              ["2", "Recibí tickets", "Cada compra te regala chances para los sorteos. 5 chances forman un ticket."],
              ["3", "Participá y ganá", "Usalo en el sorteo que quieras. Cuando se completa el cupo, se sortea solo."],
            ].map(([n, t, d]) => (
              <li key={n} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-lg font-extrabold text-orange-600 dark:text-orange-400">{n}</span>
                <span>
                  <span className="block font-bold">{t}</span>
                  <span className="block text-sm text-muted">{d}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

// src/app/page.js — Inicio: propuesta + sorteo destacado (elegido o el más cerca de sortearse)
"use client";

import Tikito from "@/components/tikito/Tikito";
import { useEffect, useState } from "react";
import Link from "next/link";
import FitImage from "@/components/ui/FitImage";
import { useSession, signIn } from "next-auth/react";
import ContentStrip from "@/components/products/ContentStrip";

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
  const left = r?.maxParticipants ? Math.max(0, r.maxParticipants - r.tickets) : null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!r?.drawAt) return;
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [r?.drawAt]);

  if (loading) return <div className="h-[560px] rounded-3xl bg-white/70 dark:bg-white/[0.04] ring-1 ring-line animate-pulse" />;
  if (!r) {
    return (
      <div className="rounded-3xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-line p-8 text-center shadow-xl shadow-violet-200/40 dark:shadow-none">
        <div className="text-5xl">🎁</div>
        <h3 className="mt-3 text-xl font-bold text-fg">Pronto, el primer gran sorteo</h3>
        <p className="mt-1 text-muted text-sm">Mientras tanto, conseguí tickets con contenido digital.</p>
        <Link href="/marketplace" className="mt-5 inline-block rounded-xl bg-gradient-to-r from-violet-600 to-orange-500 px-5 py-3 font-semibold text-white">
          Ver contenido digital
        </Link>
      </div>
    );
  }

  const stats = [
    { label: "Chances jugando", value: nf.format(r.tickets) },
    { label: "Participantes", value: nf.format(r.participants) },
    r.drawAt
      ? { label: "Se sortea en", value: timeLeft(r.drawAt) }
      : { label: "Faltan", value: left != null ? nf.format(left) : "—" },
    { label: "Cupo total", value: r.maxParticipants ? nf.format(r.maxParticipants) : "—" },
  ];

  return (
    <div className="relative">
      {/* Tickets flotando */}
      <div className="home-float pointer-events-none absolute -left-10 top-1/2 hidden lg:block h-16 w-11 rotate-[-25deg] rounded-xl bg-white/70 dark:bg-white/[0.04] ring-1 ring-violet-200 dark:ring-violet-400/30 shadow-lg backdrop-blur" />
      <div className="home-float-slow pointer-events-none absolute -right-8 top-20 hidden lg:block h-14 w-10 rotate-[30deg] rounded-xl bg-white/70 dark:bg-white/[0.04] ring-1 ring-violet-200 dark:ring-violet-400/30 shadow-lg backdrop-blur" />

      <div className="relative rounded-3xl bg-white/85 dark:bg-white/[0.04] backdrop-blur ring-1 ring-line p-6 shadow-[0_30px_80px_-30px_rgba(124,58,237,0.45)] dark:shadow-[0_30px_80px_-30px_rgba(124,58,237,0.6)]">
        {/* Etiqueta: Tikito presenta el sorteo */}
        <div className="absolute -top-5 left-1/2 flex -translate-x-1/2 items-end whitespace-nowrap">
          <span className="relative z-10 -mr-2 -mb-1">
            <Tikito expr={data.reason === "featured" ? "festejo" : "sorpresa"} size={34} />
          </span>
          <span className="rounded-full bg-elev px-4 py-1.5 text-[13px] font-semibold text-fg shadow-md ring-1 ring-line">
            <span className="bg-gradient-to-r from-violet-600 to-orange-500 bg-clip-text text-transparent dark:from-violet-300 dark:to-orange-300">
              {data.reason === "featured" ? "Sorteo destacado" : "A punto de sortearse"}
            </span>
          </span>
        </div>

        <Link href={`/sorteo/${r.id}`} className="block">
          <div className="relative mx-auto mt-3 aspect-[4/3] w-full overflow-hidden rounded-2xl bg-white ring-1 ring-line">
            {r.imageUrl ? (
              <FitImage src={r.imageUrl} alt={r.title} eager />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-7xl">🎁</div>
            )}
          </div>
          <h3 className="mt-4 text-center text-2xl font-extrabold text-fg">{r.title}</h3>
        </Link>

        <div className="mt-4">
          <div className="flex justify-between text-sm">
            <span className="text-muted">Progreso del sorteo</span>
            <span className="font-bold text-fg">{pct.toFixed(1)}%</span>
          </div>
          <div className="mt-1.5 h-2.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-500 to-orange-500 transition-[width] duration-1000" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>{nf.format(r.tickets)} / {nf.format(r.maxParticipants || 0)} chances</span>
            <span>{r.drawAt ? "Cupo completo: se sortea solo" : "Se sortea al completarse"}</span>
          </div>
        </div>

        {/* Números del sorteo: limpios, sin íconos genéricos */}
        <div className="mt-4 grid grid-cols-2 divide-line rounded-2xl bg-card ring-1 ring-line sm:grid-cols-4 sm:divide-x [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-line sm:[&>*:nth-child(-n+2)]:border-b-0">
          {stats.map((s) => (
            <div key={s.label} className="px-3 py-3 text-center">
              <span className="block truncate text-xl font-extrabold tabular-nums text-fg">{s.value}</span>
              <span className="mt-0.5 block text-[11px] leading-tight text-muted">{s.label}</span>
            </div>
          ))}
        </div>

        <Link
          href={`/sorteo/${r.id}`}
          className="mt-5 block rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-500 to-orange-500 py-3.5 text-center font-bold text-white shadow-lg shadow-fuchsia-500/25 transition hover:brightness-110"
        >
          Participar en este sorteo
        </Link>
      </div>
    </div>
  );
}

export default function HomePage() {
  const { data: session } = useSession();
  const role = String(session?.user?.role || "").toUpperCase();
  const isAdmin = role === "ADMIN" || role === "SUPERADMIN";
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

  const players = data?.stats?.activePlayers || 0;

  const pillars = [
    { ico: I.book, tk: "feliz", title: "Contenido que sirve", text: "Cursos, libros y actividades. Lo que comprás es tuyo, lo descargás cuando quieras." },
    { ico: I.ticket, tk: "guino", title: "Tickets de regalo", text: "Cada $10.000 en compras te da un ticket: 5 chances para repartir en los sorteos que elijas." },
    { ico: I.dice, tk: "sorpresa", title: "Azar que se puede verificar", text: "El sorteo usa un número público (drand) y publica el orden completo." },
    { ico: I.trophy, tk: "festejo", title: "Premio garantizado", text: "El organizador cobra recién cuando el ganador confirma que recibió el premio." },
  ];

  return (
    <div className="relative min-h-screen overflow-hidden bg-app text-fg">
      {/* Fondo suave */}
      <div className="pointer-events-none absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-orange-200/50 dark:bg-orange-500/10 blur-3xl" />
      <div className="pointer-events-none absolute top-0 right-0 h-[600px] w-[600px] rounded-full bg-violet-200/60 dark:bg-violet-600/15 blur-3xl" />

      <div className="relative mx-auto max-w-6xl px-4 pt-8 sm:pt-14 pb-16">
        <div className="grid items-center gap-10 lg:gap-12 lg:grid-cols-2">
          {/* Izquierda */}
          <div className="home-in">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.05] tracking-tight">
              Comprá contenido digital.
              <span className="block bg-gradient-to-r from-violet-600 via-fuchsia-500 to-orange-500 bg-clip-text text-transparent">
                Ganá premios con tus tickets.
              </span>
            </h1>
            <p className="mt-5 max-w-lg text-lg text-muted">
              Cursos, libros, actividades y más. Cada compra te regala tickets: cada uno son 5 chances para sorteos transparentes.
            </p>

            <div className="mt-8 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
              <Link
                href="/marketplace"
                className="col-span-2 justify-center sm:justify-start inline-flex items-center gap-2 rounded-xl bg-orange-500 px-6 py-3 font-semibold text-white shadow-lg shadow-orange-500/30 hover:bg-orange-600"
              >
                <Ico d={I.book} /> Ver el Marketplace
              </Link>
              <Link
                href="/sorteos"
                className="col-span-2 justify-center sm:justify-start inline-flex items-center gap-2 rounded-xl bg-card px-6 py-3 font-semibold ring-1 ring-line hover:ring-fg/30"
              >
                <Ico d={I.sparkle} /> Ver los sorteos
              </Link>
              {isAdmin && (
                <Link href="/admin" className="col-span-2 justify-center sm:justify-start inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm text-muted ring-1 ring-line hover:bg-card">
                  <Ico d={I.key} className="w-4 h-4" /> Panel admin
                </Link>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
              {players > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  🔥 <b className="text-fg">{nf.format(players)}</b> {players === 1 ? "persona participando" : "personas participando"} ahora
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <Ico d={I.shield} className="w-4 h-4" /> Sorteos verificables por cualquiera
              </span>
            </div>
          </div>

          {/* Derecha */}
          <div className="home-in-late">
            <FeaturedCard data={data} loading={loading} />
          </div>
        </div>

        {/* Por qué Riftea */}
        <section className="mt-14 sm:mt-24">
          <h2 className="text-center text-2xl sm:text-3xl font-extrabold">Simple y transparente</h2>
          <div className="mt-6 sm:mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {pillars.map((p) => (
              <div key={p.title} className="rounded-2xl bg-card p-4 sm:p-5 ring-1 ring-line shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
                <Tikito expr={p.tk} size={44} />
                <h3 className="mt-2 font-bold leading-snug">{p.title}</h3>
                <p className="mt-1 text-xs sm:text-sm text-muted">{p.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Cómo funciona */}
        <section className="mt-12 sm:mt-20 rounded-3xl bg-card p-6 sm:p-8 ring-1 ring-line">
          <h2 className="text-2xl font-extrabold">Cómo funciona</h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3">
            {[
              ["1", "Comprá contenido", "Elegí un curso, libro o actividad. Te llega al instante a Mis compras."],
              ["2", "Recibí tickets", "Por cada $10.000 te regalamos un ticket de 5 chances."],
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

        {/* Contenido */}
        <section className="mt-16 rounded-3xl bg-card ring-1 ring-line p-6">
          <ContentStrip />
        </section>
      </div>
    </div>
  );
}

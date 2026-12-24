"use client";
// Mis álbumes: sobres sin abrir arriba y cada álbum como un libro con su progreso
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { albumArt } from "@/lib/seed-albums";

function MiniPacks({ art }) {
  return (
    <div className="relative h-20 w-28 shrink-0">
      {[-14, 0, 14].map((r, i) => (
        <div
          key={i}
          className="absolute top-1 h-[72px] w-12 overflow-hidden rounded-[5px] border border-white/40 bg-gradient-to-br from-orange-500 via-rose-500 to-violet-600 shadow-lg"
          style={{ left: 10 + i * 30, transform: `rotate(${r}deg) translateY(${i === 1 ? -4 : 0}px)`, zIndex: i === 1 ? 2 : 1 }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {art && <img src={art} alt="" className="h-full w-full object-cover" />}
        </div>
      ))}
    </div>
  );
}

function BookCover({ src, fallback, title }) {
  return (
    <div className="relative mx-auto w-[78%] max-w-sm" style={{ perspective: "1200px" }}>
      {/* hojas del costado y de abajo */}
      <div className="absolute inset-x-[3%] -bottom-[10px] h-full rounded-r-md bg-gradient-to-b from-amber-200 via-sky-300 to-emerald-300" />
      <div className="absolute inset-x-[2%] -bottom-[6px] h-full rounded-r-md bg-[#f6efe0]" />
      <div className="relative aspect-[3/4] overflow-hidden rounded-r-md rounded-l-sm shadow-[0_25px_40px_-18px_rgba(0,0,0,.7)] transition duration-300 group-hover:-translate-y-1 group-hover:rotate-[-1deg]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src || fallback ? <img src={src || fallback} alt={title} className="h-full w-full object-cover" /> : <div className="h-full w-full bg-gradient-to-br from-orange-500 to-violet-600" />}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/40 to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 left-4 w-px bg-white/20" />
      </div>
    </div>
  );
}

export default function AlbumesPage() {
  const { status } = useSession();
  const [items, setItems] = useState(null);
  const [packs, setPacks] = useState(null);
  useEffect(() => {
    fetch("/api/albums", { cache: "no-store" }).then((r) => r.json()).then((j) => setItems(j.items || [])).catch(() => setItems([]));
    if (status === "authenticated")
      fetch("/api/me/packs", { cache: "no-store" }).then((r) => r.json()).then((j) => setPacks((j.items || []).length)).catch(() => setPacks(0));
  }, [status]);

  const firstArt = albumArt(items?.[0]?.title, true);

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 pb-24">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-4xl font-black tracking-tight">Mis álbumes</h1>
          <Link href="/albumes/crear" className="border-b-2 border-current pb-0.5 text-sm font-semibold text-muted hover:text-fg">+ Crear álbum</Link>
        </div>

        {status === "authenticated" && packs !== null && (
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-card p-3 pr-4">
            <MiniPacks art={firstArt} />
            <div className="h-12 w-px bg-line" />
            <div className="min-w-0 flex-1">
              <div className="text-2xl font-black leading-tight">
                {packs} {packs === 1 ? "sobre" : "sobres"}
              </div>
              <div className="text-sm text-muted">{packs ? "sin abrir" : "Ganalos jugando"}</div>
            </div>
            {packs > 0 ? (
              <Link href="/sobres" className="rounded-xl bg-orange-500 px-5 py-2.5 text-lg font-bold text-white shadow-md hover:bg-orange-600">Abrir</Link>
            ) : (
              <Link href="/marketplace?type=GAME" className="rounded-xl border border-line px-4 py-2 text-sm font-bold hover:bg-hover">Jugar</Link>
            )}
          </div>
        )}

        {!items && <p className="text-muted">Cargando…</p>}
        {items && items.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line p-6 text-center text-muted">Todavía no hay álbumes publicados. ¿Sos artista? Creá el primero.</p>
        )}

        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
          {(items || []).map((a) => {
            const pct = a.progress.total ? (a.progress.have / a.progress.total) * 100 : 0;
            const done = a.progress.total > 0 && a.progress.have === a.progress.total;
            return (
              <Link key={a.id} href={`/albumes/${a.id}`} className="group block">
                <BookCover src={albumArt(a.title)} fallback={a.coverUrl} title={a.title} />
                <div className="mt-6 flex items-end justify-between gap-3 px-1">
                  <div className="min-w-0">
                    <div className="truncate text-2xl font-black">{a.title}</div>
                    <div className="truncate text-sm text-muted">de {a.artist}</div>
                  </div>
                  <div className="shrink-0 text-sm font-bold text-muted">{done ? "🏆 Completo" : `${a.progress.have} de ${a.progress.total}`}</div>
                </div>
                <div className="mx-1 mt-2 h-2.5 overflow-hidden rounded-full bg-hover">
                  <div className="h-full rounded-full bg-orange-500" style={{ width: `${Math.max(pct, a.progress.have ? 3 : 0)}%` }} />
                </div>
                <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-line bg-card py-3 text-lg font-bold group-hover:bg-hover">
                  Ver álbum <span aria-hidden>→</span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

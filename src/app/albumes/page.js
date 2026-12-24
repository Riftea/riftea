"use client";
// Mis álbumes: sobres sin abrir arriba y cada álbum como un libro con su progreso
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { albumArt, packArt } from "@/lib/seed-albums";

// Sobres en 3D: arte del álbum, sellos dentados arriba y abajo, brillo metalizado y forma de almohadita
function MiniPacks({ art }) {
  const crimp = "repeating-linear-gradient(90deg,#d7dbe2 0 3px,#9aa1ad 3px 5px)";
  return (
    <div className="relative h-24 w-32 shrink-0" style={{ perspective: "500px" }}>
      {[-13, 0, 13].map((r, i) => (
        <div
          key={i}
          className="absolute top-2 h-[84px] w-[56px]"
          style={{ left: 6 + i * 31, transform: `rotate(${r}deg) rotateY(${-r}deg) translateY(${i === 1 ? -5 : 0}px)`, zIndex: i === 1 ? 2 : 1 }}
        >
          <div className="absolute inset-0 overflow-hidden rounded-[3px] bg-gradient-to-br from-orange-500 via-rose-500 to-violet-600 shadow-[0_8px_14px_-4px_rgba(0,0,0,.6)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {art && <img src={art} alt="" className="h-full w-full object-cover" />}
            <div className="absolute inset-0" style={{ background: "radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,.35))" }} />
            <div className="absolute inset-0 bg-gradient-to-br from-white/40 via-transparent to-white/10 mix-blend-overlay" />
          </div>
          <div className="absolute inset-x-0 -top-[3px] h-[7px] rounded-[1px]" style={{ background: crimp }} />
          <div className="absolute inset-x-0 -bottom-[3px] h-[7px] rounded-[1px]" style={{ background: crimp }} />
        </div>
      ))}
    </div>
  );
}

// Álbum en 3D: tapa, lomo y el canto de las hojas (al costado y abajo), como un libro de verdad
function BookCover({ src, fallback, title }) {
  const T = 22; // grosor
  return (
    <div className="relative mx-auto w-[74%] max-w-sm py-4" style={{ perspective: "1300px" }}>
      <div className="absolute inset-x-[8%] bottom-1 h-6 rounded-[50%] bg-black/45 blur-xl" />
      <div
        className="relative aspect-[3/4] transition-transform duration-500 group-hover:[transform:rotateY(-12deg)_rotateX(6deg)]"
        style={{ transformStyle: "preserve-3d", transform: "rotateY(-24deg) rotateX(14deg) rotateZ(1.5deg)" }}
      >
        {/* canto derecho: hojas */}
        <div
          className="absolute top-[1%] h-[98%]"
          style={{
            width: T,
            left: `calc(100% - ${T / 2}px)`,
            transform: "rotateY(90deg)",
            background: "repeating-linear-gradient(to right,#f7f1e3 0 2px,#d9cfb9 2px 3px)",
            boxShadow: "inset 0 0 6px rgba(0,0,0,.25)",
          }}
        />
        {/* canto de abajo: hojas de colores */}
        <div
          className="absolute left-[2%] w-[97%]"
          style={{
            height: T,
            top: `calc(100% - ${T / 2}px)`,
            transform: "rotateX(-90deg)",
            background: "linear-gradient(to bottom,#f7f1e3 0 25%,#ffd43b 25% 42%,#69db7c 42% 58%,#4dabf7 58% 75%,#f783ac 75% 88%,#e9dfc8 88%)",
            boxShadow: "inset 0 0 5px rgba(0,0,0,.25)",
          }}
        />
        {/* hojas de colores que asoman abajo, como en el álbum de papel */}
        {["#f7f1e3", "#4dabf7", "#69db7c", "#ffd43b", "#f7f1e3"].map((c, i) => (
          <div
            key={i}
            className="absolute inset-0 rounded-r-md"
            style={{ background: c, transform: `translate(${2 + i * 1.2}px, ${3 + i * 2.2}px) translateZ(${T / 2 - 3 - i * 4}px)`, boxShadow: "0 1px 1px rgba(0,0,0,.15)" }}
          />
        ))}
        {/* contratapa */}
        <div className="absolute inset-0 rounded-r-md bg-[#e9dfc8]" style={{ transform: `translateZ(${-T / 2}px)` }} />
        {/* tapa */}
        <div className="absolute inset-0 overflow-hidden rounded-r-md rounded-l-sm" style={{ transform: `translateZ(${T / 2}px)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src || fallback ? <img src={src || fallback} alt={title} className="h-full w-full object-cover" /> : <div className="h-full w-full bg-gradient-to-br from-orange-500 to-violet-600" />}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-black/45 via-white/15 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 left-[18px] w-px bg-black/25" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/15 via-transparent to-black/20" />
        </div>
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

  const firstArt = packArt(items?.[0]?.title, true) || albumArt(items?.[0]?.title, true);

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

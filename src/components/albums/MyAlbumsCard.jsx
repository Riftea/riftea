"use client";
// Perfil: "Mis álbumes" con el progreso de cada uno, insignias de completos y sobres sin abrir
import { useEffect, useState } from "react";
import Link from "next/link";

export default function MyAlbumsCard({ className = "" }) {
  const [albums, setAlbums] = useState(null);
  const [packs, setPacks] = useState(0);
  useEffect(() => {
    fetch("/api/albums", { cache: "no-store" }).then((r) => r.json()).then((j) => setAlbums(j.items || [])).catch(() => setAlbums([]));
    fetch("/api/me/packs", { cache: "no-store" }).then((r) => r.json()).then((j) => setPacks((j.items || []).length)).catch(() => {});
  }, []);
  const started = (albums || []).filter((a) => a.progress.have > 0);
  const done = started.filter((a) => a.progress.have === a.progress.total);
  return (
    <section className={className}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold">📒 Mis álbumes</h3>
        <Link href="/albumes" className="text-sm font-semibold text-orange-600 hover:underline dark:text-orange-400">Ver todos →</Link>
      </div>
      {done.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {done.map((a) => (
            <span key={a.id} className="rounded-full bg-amber-400 px-2.5 py-1 text-xs font-black text-zinc-900">🏆 {a.title}</span>
          ))}
        </div>
      )}
      {packs > 0 && (
        <Link href="/sobres" className="mt-3 flex items-center justify-between rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-2 font-bold text-zinc-900">
          🎁 {packs} {packs === 1 ? "sobre" : "sobres"} sin abrir <span>Abrir →</span>
        </Link>
      )}
      <div className="mt-3 space-y-2">
        {albums === null && <p className="text-sm text-muted">Cargando…</p>}
        {albums && started.length === 0 && <p className="text-sm text-muted">Todavía no pegaste figuritas. Ganá sobres jugando y empezá tu colección.</p>}
        {started.map((a) => (
          <Link key={a.id} href={`/albumes/${a.id}`} className="flex items-center gap-3 rounded-xl p-1 hover:bg-hover">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {a.coverUrl ? <img src={a.coverUrl} alt="" className="h-12 w-9 rounded object-cover" /> : <div className="h-12 w-9 rounded bg-hover" />}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{a.title}</div>
              <div className="h-1.5 overflow-hidden rounded-full bg-hover">
                <div className="h-full bg-orange-500" style={{ width: `${(a.progress.have / a.progress.total) * 100}%` }} />
              </div>
            </div>
            <span className="text-xs font-bold">{a.progress.have}/{a.progress.total}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

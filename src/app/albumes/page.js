"use client";
// Todos los álbumes publicados, con mi progreso y mis sobres sin abrir
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";

export default function AlbumesPage() {
  const { status } = useSession();
  const [items, setItems] = useState(null);
  const [packs, setPacks] = useState(0);
  useEffect(() => {
    fetch("/api/albums", { cache: "no-store" }).then((r) => r.json()).then((j) => setItems(j.items || [])).catch(() => setItems([]));
    fetch("/api/me/packs", { cache: "no-store" }).then((r) => r.json()).then((j) => setPacks((j.items || []).length)).catch(() => {});
  }, [status]);

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 pb-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold">📒 Álbumes de figuritas</h1>
            <p className="text-sm text-muted">Ganá sobres jugando y completá los álbumes de cada artista.</p>
          </div>
          <Link href="/albumes/crear" className="rounded-xl border border-line bg-card px-4 py-2 text-sm font-semibold hover:bg-hover">🎨 Crear mi álbum</Link>
        </div>

        {packs > 0 && (
          <Link href="/sobres" className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 p-4 font-bold text-zinc-900 shadow-lg">
            <span className="text-lg">🎁 Tenés {packs} {packs === 1 ? "sobre" : "sobres"} sin abrir</span>
            <span className="rounded-xl bg-zinc-900 px-4 py-2 text-white">Abrir</span>
          </Link>
        )}

        {!items && <p className="text-muted">Cargando…</p>}
        {items && items.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line p-6 text-center text-muted">Todavía no hay álbumes publicados. ¿Sos artista? Creá el primero.</p>
        )}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {(items || []).map((a) => {
            const pct = a.progress.total ? Math.round((a.progress.have / a.progress.total) * 100) : 0;
            const done = a.progress.total > 0 && a.progress.have === a.progress.total;
            return (
              <Link key={a.id} href={`/albumes/${a.id}`} className="group overflow-hidden rounded-2xl border border-line bg-card">
                <div className="relative aspect-[3/4] bg-hover">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {a.coverUrl && <img src={a.coverUrl} alt="" className="h-full w-full object-cover transition group-hover:scale-105" />}
                  {done && <span className="absolute right-2 top-2 rounded-full bg-amber-400 px-2 py-1 text-xs font-black text-zinc-900">🏆 Completo</span>}
                </div>
                <div className="space-y-1 p-3">
                  <div className="truncate font-bold">{a.title}</div>
                  <div className="truncate text-xs text-muted">de {a.artist}</div>
                  <div className="h-2 overflow-hidden rounded-full bg-hover">
                    <div className="h-full rounded-full bg-orange-500" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="text-xs text-muted">{a.progress.have} de {a.progress.total}</div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

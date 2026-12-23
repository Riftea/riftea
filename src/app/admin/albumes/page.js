"use client";
// Superadmin: todos los álbumes, primero los que esperan aprobación
import { useEffect, useState } from "react";
import Link from "next/link";

const LABEL = { PENDING: "⏳ Para revisar", APPROVED: "✅ Publicado", REJECTED: "❌ No aprobado" };

export default function AdminAlbumes() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    fetch("/api/albums/mine?all=1", { cache: "no-store" }).then((r) => r.json()).then((j) => setItems(j.items || [])).catch(() => setItems([]));
  }, []);
  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <Link href="/admin" className="text-sm text-muted hover:underline">← Panel</Link>
        <h1 className="text-3xl font-extrabold">📒 Álbumes de figuritas</h1>
        <p className="text-sm text-muted">Entrá a cada álbum para ver las figuritas y aprobarlo o rechazarlo.</p>
        {!items && <p className="text-muted">Cargando…</p>}
        {items?.length === 0 && <p className="text-muted">Todavía nadie subió un álbum.</p>}
        {(items || []).map((a) => (
          <Link key={a.id} href={`/albumes/${a.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-card p-2 hover:bg-hover">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {a.coverUrl ? <img src={a.coverUrl} alt="" className="h-16 w-12 rounded object-cover" /> : <div className="h-16 w-12 rounded bg-hover" />}
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{a.title}</div>
              <div className="text-xs text-muted">de {a.artist} · {a.size} figuritas</div>
            </div>
            <span className="shrink-0 text-xs font-semibold">{LABEL[a.status] || a.status}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

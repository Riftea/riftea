"use client";
// Un álbum: los lugares de todas las figuritas; las que tengo a color, las que me faltan en gris
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import StickerCard, { RARITY } from "@/components/albums/StickerCard";

export default function AlbumPage() {
  const { id } = useParams();
  const { status } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    fetch(`/api/albums/${id}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "No encontrado");
        setData(j);
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [id, status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function review(st) {
    const note = st === "REJECTED" ? window.prompt("¿Por qué no se aprueba? (lo ve el artista)") || "" : "";
    setBusy(true);
    await fetch(`/api/albums/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: st, note }) });
    setBusy(false);
    load();
  }

  if (error) return <div className="min-h-screen bg-app p-8 text-center text-muted">{error}</div>;
  if (!data) return <div className="min-h-screen bg-app p-8 text-center text-muted">Cargando…</div>;
  const a = data.album;
  const { have, total } = data.progress;
  const done = total > 0 && have === total;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 pb-24">
        <Link href="/albumes" className="text-sm text-muted hover:underline">← Álbumes</Link>

        {a.status !== "APPROVED" && (
          <div className={`rounded-xl p-3 text-sm ${a.status === "REJECTED" ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-amber-500/10 text-amber-800 dark:text-amber-200"}`}>
            {a.status === "PENDING" ? "⏳ Este álbum está esperando aprobación. Solo lo ven el artista y el superadmin." : `❌ No aprobado${a.reviewNote ? `: ${a.reviewNote}` : ""}`}
            {data.canReview && a.status === "PENDING" && (
              <div className="mt-2 flex gap-2">
                <button disabled={busy} onClick={() => review("APPROVED")} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white">✅ Aprobar</button>
                <button disabled={busy} onClick={() => review("REJECTED")} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white">Rechazar</button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold">{a.title}</h1>
            <p className="text-sm text-muted">
              de <Link href={a.artistProfile} className="font-semibold hover:underline">{a.artist}</Link>
            </p>
            {a.description && <p className="mt-2 max-w-2xl text-sm text-muted">{a.description}</p>}
          </div>
          <div className="text-right">
            <div className="text-2xl font-black">{have}/{total}</div>
            {done ? <div className="text-sm font-bold text-amber-600">🏆 ¡Completo!</div> : <div className="text-xs text-muted">figuritas</div>}
          </div>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-hover">
          <div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-amber-400" style={{ width: `${total ? (have / total) * 100 : 0}%` }} />
        </div>

        {status !== "authenticated" && <p className="text-sm text-muted">Iniciá sesión para ver tus figuritas.</p>}

        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-8">
          {a.stickers.map((s) => (
            <StickerCard key={s.id} s={s} onClick={s.imageUrl ? () => setZoom(s) : undefined} />
          ))}
        </div>

        <p className="text-xs text-muted">Los sobres se ganan jugando: 1 por duelo ganado y hasta 1 por juego por día.</p>
      </div>

      {zoom && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-6" onClick={() => setZoom(null)}>
          <div className="max-w-sm space-y-3 text-center text-white" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={zoom.imageUrl} alt="" className="max-h-[70vh] w-auto rounded-2xl" />
            <div className="font-bold">
              #{zoom.number} {zoom.title || ""} · {RARITY[zoom.rarity]?.label}
              {zoom.count > 1 ? ` · tenés ${zoom.count}` : ""}
            </div>
            <button onClick={() => setZoom(null)} className="rounded-xl bg-white/15 px-4 py-2">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}

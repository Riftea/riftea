"use client";
// Un álbum tipo libro: hojas con espacios numerados; las figuritas que conseguís las pegás vos
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { RARITY } from "@/components/albums/StickerCard";
import AlbumBook from "@/components/albums/AlbumBook";

export default function AlbumPage() {
  const { id } = useParams();
  const { status } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [fresh, setFresh] = useState(() => new Set());
  const [pasting, setPasting] = useState(false);
  const goTo = useRef(null);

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

  // Pegar: va a la hoja de la figurita, la pega con animación y la guarda
  async function paste(list) {
    if (pasting || !list.length) return;
    setPasting(true);
    for (const st of list) {
      if (goTo.current) await goTo.current(st.id);
      setData((d) => ({ ...d, album: { ...d.album, stickers: d.album.stickers.map((x) => (x.id === st.id ? { ...x, pasted: true } : x)) } }));
      setFresh((f) => new Set(f).add(st.id));
      if (navigator.vibrate) navigator.vibrate(25);
      await new Promise((r) => setTimeout(r, list.length > 1 ? 380 : 650));
    }
    fetch(`/api/albums/${id}/paste`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stickerIds: list.map((x) => x.id) }) }).catch(() => {});
    setPasting(false);
  }

  if (error) return <div className="min-h-screen bg-app p-8 text-center text-muted">{error}</div>;
  if (!data) return <div className="min-h-screen bg-app p-8 text-center text-muted">Cargando…</div>;
  const a = data.album;
  const { have, total } = data.progress;
  const toPaste = a.stickers.filter((x) => x.count > 0 && !x.pasted);
  const repeated = a.stickers.reduce((n, x) => n + Math.max(0, (x.count || 0) - 1), 0);

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-8 pb-24">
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
              de <Link href={a.artistProfile} className="font-semibold hover:underline">{a.artist}</Link> · {have}/{total} figuritas
            </p>
          </div>
          {data.canPreview && (
            <button onClick={() => setPreview((v) => !v)} className="rounded-xl border border-line bg-card px-3 py-1.5 text-xs font-bold">
              {preview ? "🙈 Ocultar figuritas" : "👁 Ver todas (admin)"}
            </button>
          )}
        </div>

        {status !== "authenticated" && <p className="text-sm text-muted">Iniciá sesión para pegar tus figuritas.</p>}

        {toPaste.length > 0 && (
          <div className="rounded-2xl border border-orange-300 bg-orange-50 p-3 dark:bg-orange-500/10">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-bold">📥 Para pegar ({toPaste.length})</span>
              <button disabled={pasting} onClick={() => paste(toPaste)} className="rounded-xl bg-orange-500 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-60">
                Pegar todas
              </button>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {toPaste.map((st) => (
                <button key={st.id} disabled={pasting} onClick={() => paste([st])} className="relative w-16 shrink-0 overflow-hidden rounded-md bg-white p-[2px] shadow" aria-label={`Pegar la ${st.number}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={st.thumbUrl || st.imageUrl} alt="" className="aspect-[3/4] w-full rounded object-cover" />
                  <span className="absolute left-0.5 top-0.5 rounded bg-black/70 px-1 text-[9px] font-black text-white">{st.number}</span>
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted">Tocá una figurita (o su espacio en el álbum) para pegarla.</p>
          </div>
        )}

        <AlbumBook
          album={a}
          have={have}
          total={total}
          preview={preview}
          freshIds={fresh}
          goToRef={goTo}
          onPaste={(st) => paste([st])}
          onZoom={setZoom}
        />

        {repeated > 0 && <p className="text-center text-xs text-muted">Tenés {repeated} repetida{repeated > 1 ? "s" : ""}.</p>}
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

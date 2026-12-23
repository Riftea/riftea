"use client";
// Abrir sobres: elegís el álbum, se abre el sobre y las 5 figuritas se dan vuelta de a una
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import StickerCard, { RARITY } from "@/components/albums/StickerCard";

export default function SobresPage() {
  const { status } = useSession();
  const [packs, setPacks] = useState(null);
  const [albums, setAlbums] = useState([]);
  const [albumId, setAlbumId] = useState("");
  const [opening, setOpening] = useState(null); // resultado del sobre abierto
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = () => {
    fetch("/api/me/packs", { cache: "no-store" }).then((r) => r.json()).then((j) => setPacks(j.items || [])).catch(() => setPacks([]));
    fetch("/api/albums", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        const list = (j.items || []).filter((a) => a.progress.total > 0);
        setAlbums(list);
        setAlbumId((cur) => cur || list.find((a) => a.progress.have < a.progress.total)?.id || list[0]?.id || "");
      })
      .catch(() => {});
  };
  useEffect(() => {
    if (status === "authenticated") load();
  }, [status]);

  // Las figuritas se dan vuelta de a una
  useEffect(() => {
    if (!opening || shown >= opening.stickers.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 700 : 550);
    return () => clearTimeout(t);
  }, [opening, shown]);

  async function open() {
    if (!packs?.length || !albumId) return;
    setBusy(true);
    setErr("");
    const r = await fetch(`/api/me/packs/${packs[0].id}/open`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ albumId }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error || "No se pudo abrir");
    setShown(0);
    setOpening(j);
    setPacks((p) => p.slice(1));
    try {
      navigator.vibrate?.([40, 60, 40]);
    } catch {}
  }

  if (status === "unauthenticated")
    return (
      <div className="min-h-screen bg-app p-8 text-center">
        <p className="mb-3 text-muted">Iniciá sesión para ver tus sobres.</p>
        <button onClick={() => signIn()} className="rounded-xl bg-orange-500 px-5 py-2 font-bold text-white">Iniciar sesión</button>
      </div>
    );

  const finished = opening && shown >= opening.stickers.length;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 pb-24 text-center">
        <h1 className="text-3xl font-extrabold">🎁 Mis sobres</h1>

        {!opening && (
          <>
            {packs === null ? (
              <p className="text-muted">Cargando…</p>
            ) : packs.length === 0 ? (
              <div className="space-y-2 rounded-2xl border border-dashed border-line p-6 text-muted">
                <p>No tenés sobres para abrir.</p>
                <p className="text-sm">Se ganan jugando: 1 por cada duelo ganado y hasta 1 por juego por día.</p>
                <Link href="/marketplace?type=GAME" className="inline-block rounded-xl bg-orange-500 px-4 py-2 font-bold text-white">🎮 Ir a los juegos</Link>
              </div>
            ) : albums.length === 0 ? (
              <p className="text-muted">Tenés {packs.length} sobres, pero todavía no hay álbumes publicados. Guardalos para cuando salga el primero.</p>
            ) : (
              <div className="space-y-5">
                <div className="mx-auto flex h-56 w-40 items-center justify-center rounded-3xl bg-gradient-to-br from-orange-400 via-amber-400 to-pink-500 text-6xl shadow-2xl ring-4 ring-white/50 animate-[pulse_2s_ease-in-out_infinite]">🎁</div>
                <p className="text-lg font-bold">Tenés {packs.length} {packs.length === 1 ? "sobre" : "sobres"}</p>
                <label className="mx-auto block max-w-xs text-left text-sm">
                  <span className="mb-1 block font-semibold">¿Para qué álbum lo abrís?</span>
                  <select value={albumId} onChange={(e) => setAlbumId(e.target.value)} className="w-full rounded-xl border border-line bg-card px-3 py-2.5">
                    {albums.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.progress.have}/{a.progress.total})
                      </option>
                    ))}
                  </select>
                </label>
                <button onClick={open} disabled={busy} className="rounded-2xl bg-orange-500 px-8 py-3 text-lg font-black text-white shadow-lg disabled:opacity-60">
                  {busy ? "Abriendo…" : "Abrir sobre"}
                </button>
                {err && <p className="text-sm text-red-600">{err}</p>}
              </div>
            )}
          </>
        )}

        {opening && (
          <div className="space-y-5">
            <p className="text-sm text-muted">{opening.album.title}</p>
            <div className="flex flex-wrap justify-center gap-3">
              {opening.stickers.map((s, i) => (
                <div key={i} className="w-28 sm:w-32" style={{ perspective: 800 }}>
                  <div
                    className="relative transition-transform duration-500"
                    style={{ transformStyle: "preserve-3d", transform: i < shown ? "rotateY(0deg)" : "rotateY(180deg)" }}
                  >
                    <div style={{ backfaceVisibility: "hidden" }}>
                      <StickerCard s={{ ...s, count: 1 }} isNew={s.isNew} />
                      <div className="mt-1 text-[11px] font-semibold">{RARITY[s.rarity]?.label}</div>
                    </div>
                    <div
                      className="absolute inset-0 flex aspect-[3/4] items-center justify-center rounded-xl bg-gradient-to-br from-orange-400 to-pink-500 text-3xl"
                      style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
                    >
                      ✨
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {finished && (
              <div className="space-y-3">
                {opening.completed && <p className="text-2xl font-black text-amber-500">🏆 ¡Completaste el álbum!</p>}
                <p className="text-sm text-muted">
                  {opening.stickers.filter((s) => s.isNew).length} nuevas · llevás {opening.progress.have} de {opening.progress.total}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {packs?.length > 0 && (
                    <button onClick={() => setOpening(null)} className="rounded-xl bg-orange-500 px-5 py-2.5 font-bold text-white">
                      Abrir otro ({packs.length})
                    </button>
                  )}
                  <Link href={`/albumes/${opening.album.id}`} className="rounded-xl border border-line bg-card px-5 py-2.5 font-semibold">
                    Ver el álbum
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

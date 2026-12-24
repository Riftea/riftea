"use client";
// Abrir sobres: elegís el álbum y lo abrís a mano (se rasga deslizando el dedo); las figuritas se dan vuelta tocándolas
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import PackOpener from "@/components/albums/PackOpener";
import { albumArt, packArt } from "@/lib/seed-albums";

export default function SobresPage() {
  const { status } = useSession();
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [packs, setPacks] = useState(null);
  const [albums, setAlbums] = useState([]);
  const [albumId, setAlbumId] = useState("");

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

  // Abre el sobre de verdad (lo llama el sobre cuando empezás a rasgarlo)
  async function openPack() {
    const r = await fetch(`/api/me/packs/${packs[0].id}/open`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ albumId }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "No se pudo abrir");
    return j;
  }

  if (status === "unauthenticated")
    return (
      <div className="min-h-screen bg-app p-8 text-center">
        <p className="mb-3 text-muted">Iniciá sesión para ver tus sobres.</p>
        <button onClick={() => signIn()} className="rounded-xl bg-orange-500 px-5 py-2 font-bold text-white">Iniciar sesión</button>
      </div>
    );

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 pb-24 text-center">
        <div className="flex items-center gap-3 text-left">
          <Link href="/albumes" className="text-2xl text-muted hover:text-fg" aria-label="Volver a mis álbumes">←</Link>
          <h1 className="flex-1 text-3xl font-black tracking-tight">Mis sobres</h1>
          {packs?.length > 0 && <span className="text-sm font-semibold text-muted">{round + 1} de {round + packs.length}</span>}
        </div>

        {(
          <>
            {packs === null ? (
              <p className="text-muted">Cargando…</p>
            ) : packs.length === 0 ? (
              <div className="space-y-2 rounded-2xl border border-dashed border-line p-6 text-muted">
                <p>No tenés sobres para abrir.</p>
                <p className="text-sm">Se ganan jugando: 1 por cada duelo ganado y hasta 1 por juego por día. Cada sobre trae 3 figuritas.</p>
                <Link href="/marketplace?type=GAME" className="inline-block rounded-xl bg-orange-500 px-4 py-2 font-bold text-white">🎮 Ir a los juegos</Link>
              </div>
            ) : albums.length === 0 ? (
              <p className="text-muted">Tenés {packs.length} sobres, pero todavía no hay álbumes publicados. Guardalos para cuando salga el primero.</p>
            ) : (
              <div className="space-y-4">
                {albums.length > 1 && (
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
                )}
                <PackOpener
                  key={`${round}-${albumId}`}
                  albumTitle={albums.find((a) => a.id === albumId)?.title}
                  art={albumArt(albums.find((a) => a.id === albumId)?.title)}
                  packImg={packArt(albums.find((a) => a.id === albumId)?.title)}
                  remaining={Math.max(0, packs.length - 1)}
                  onOpen={openPack}
                  onDone={(what, id) => {
                    if (what === "album") router.push(`/albumes/${id}`);
                    else {
                      setPacks((p) => p.slice(1));
                      setRound((n) => n + 1);
                    }
                  }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

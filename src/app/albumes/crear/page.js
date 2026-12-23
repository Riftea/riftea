"use client";
// El artista arma su álbum: nombre, descripción y las figuritas (sus fotos o arte), cada una con su rareza.
// Al mandarlo queda esperando la aprobación del superadmin.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import { shrinkImage } from "@/lib/upload-client";
import { RARITY } from "@/components/albums/StickerCard";

const MIN = 6;
const MAX = 60;

async function upload(file) {
  const small = await shrinkImage(file, 1600, 0.88);
  const fd = new FormData();
  fd.append("file", small instanceof Blob && !(small instanceof File) ? new File([small], "figurita.jpg", { type: small.type || "image/jpeg" }) : small);
  const r = await fetch("/api/uploads", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo subir");
  return { imageUrl: j.url, thumbUrl: j.thumbUrl || null };
}

// Rareza sugerida por posición: ~70% comunes, ~24% raras, ~6% legendarias (las últimas)
function suggest(i, n) {
  const leg = Math.max(1, Math.round(n * 0.06));
  const rare = Math.round(n * 0.24);
  return i >= n - leg ? "LEGENDARY" : i >= n - leg - rare ? "RARE" : "COMMON";
}

export default function CrearAlbum() {
  const { status } = useSession();
  const router = useRouter();
  const [mine, setMine] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState([]); // { key, preview, imageUrl, thumbUrl, title, rarity, uploading, error }
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === "authenticated") fetch("/api/albums/mine").then((r) => r.json()).then((j) => setMine(j.items || [])).catch(() => {});
  }, [status]);

  async function addFiles(fileList) {
    const files = [...fileList].filter((f) => /^image\//.test(f.type)).slice(0, MAX - items.length);
    const fresh = files.map((f, i) => ({ key: `${Date.now()}-${i}`, preview: URL.createObjectURL(f), file: f, title: "", rarity: "COMMON", uploading: true }));
    setItems((cur) => {
      const all = [...cur, ...fresh];
      return all.map((it, i) => ({ ...it, rarity: it.touched ? it.rarity : suggest(i, all.length) }));
    });
    // Subir de a 3 a la vez
    for (let i = 0; i < fresh.length; i += 3) {
      await Promise.all(
        fresh.slice(i, i + 3).map(async (it) => {
          try {
            const up = await upload(it.file);
            setItems((cur) => cur.map((x) => (x.key === it.key ? { ...x, ...up, uploading: false } : x)));
          } catch (e) {
            setItems((cur) => cur.map((x) => (x.key === it.key ? { ...x, uploading: false, error: e.message } : x)));
          }
        })
      );
    }
  }

  const set = (key, patch) => setItems((cur) => cur.map((x) => (x.key === key ? { ...x, ...patch, touched: true } : x)));
  const remove = (key) => setItems((cur) => cur.filter((x) => x.key !== key));
  const move = (i, d) =>
    setItems((cur) => {
      const a = [...cur];
      const j = i + d;
      if (j < 0 || j >= a.length) return a;
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });

  const counts = items.reduce((c, x) => ({ ...c, [x.rarity]: (c[x.rarity] || 0) + 1 }), {});
  const uploading = items.some((x) => x.uploading);
  const ready = title.trim().length >= 3 && items.length >= MIN && !uploading && items.every((x) => x.imageUrl);

  async function submit() {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/albums", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, description, stickers: items.map(({ imageUrl, thumbUrl, title, rarity }) => ({ imageUrl, thumbUrl, title, rarity })) }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: j.error || "No se pudo mandar" });
    router.push(`/albumes/${j.id}`);
  }

  if (status === "unauthenticated")
    return (
      <div className="min-h-screen bg-app p-8 text-center">
        <p className="mb-3 text-muted">Iniciá sesión para crear tu álbum.</p>
        <button onClick={() => signIn()} className="rounded-xl bg-orange-500 px-5 py-2 font-bold text-white">Iniciar sesión</button>
      </div>
    );

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 pb-32">
        <Link href="/albumes" className="text-sm text-muted hover:underline">← Álbumes</Link>
        <div>
          <h1 className="text-3xl font-extrabold">🎨 Crear mi álbum</h1>
          <p className="text-sm text-muted">
            Subí entre {MIN} y {MAX} imágenes propias (lo ideal son 50): fotos, ilustraciones o arte digital, hechas por vos. Cada una es una figurita. Lo revisamos antes de publicarlo.
          </p>
        </div>

        {mine.length > 0 && (
          <div className="space-y-1 rounded-2xl border border-line bg-card p-3 text-sm">
            <div className="font-semibold">Mis álbumes</div>
            {mine.map((a) => (
              <Link key={a.id} href={`/albumes/${a.id}`} className="flex justify-between hover:underline">
                <span>{a.title} · {a.size} figuritas</span>
                <span>{a.status === "APPROVED" ? "✅ Publicado" : a.status === "PENDING" ? "⏳ En revisión" : "❌ No aprobado"}</span>
              </Link>
            ))}
          </div>
        )}

        <div className="space-y-3 rounded-2xl border border-line bg-card p-4">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Nombre del álbum *</span>
            <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 60))} placeholder="Ej: Buenos Aires de noche" className="w-full rounded-xl border border-line bg-app px-3 py-2.5" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">De qué se trata</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 600))} rows={2} className="w-full rounded-xl border border-line bg-app px-3 py-2.5" />
          </label>
        </div>

        <div className="space-y-3 rounded-2xl border border-line bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold">Figuritas ({items.length}/{MAX})</div>
              <div className="text-xs text-muted">
                Comunes {counts.COMMON || 0} · Raras {counts.RARE || 0} · Legendarias {counts.LEGENDARY || 0}. Las legendarias salen mucho menos: dejalas para tus mejores obras.
              </div>
            </div>
            <label className="cursor-pointer rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white">
              ＋ Agregar imágenes
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            </label>
          </div>
          <p className="text-xs text-muted">Formato vertical (3:4) para que se vean enteras. El orden de acá es el número de cada figurita.</p>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {items.map((x, i) => (
              <div key={x.key} className="space-y-1.5 rounded-xl border border-line bg-app p-2">
                <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-hover">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={x.preview} alt="" className="h-full w-full object-cover" />
                  <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 text-xs font-bold text-white">{i + 1}</span>
                  {x.uploading && <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-xs font-bold text-white">Subiendo…</span>}
                  {x.error && <span className="absolute inset-x-0 bottom-0 bg-red-600 p-1 text-[10px] text-white">{x.error}</span>}
                </div>
                <input value={x.title} onChange={(e) => set(x.key, { title: e.target.value.slice(0, 40) })} placeholder="Nombre (opcional)" className="w-full rounded-lg border border-line bg-card px-2 py-1 text-xs" />
                <select value={x.rarity} onChange={(e) => set(x.key, { rarity: e.target.value })} className="w-full rounded-lg border border-line bg-card px-2 py-1 text-xs">
                  {Object.entries(RARITY).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <div className="flex justify-between text-xs">
                  <button onClick={() => move(i, -1)} disabled={i === 0} className="px-1 disabled:opacity-30">◀</button>
                  <button onClick={() => remove(x.key)} className="text-red-600">Quitar</button>
                  <button onClick={() => move(i, 1)} disabled={i === items.length - 1} className="px-1 disabled:opacity-30">▶</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" required id="own" className="mt-1" />
          <span>Las imágenes son mías y tengo derecho a publicarlas. No muestran a personas sin su permiso ni marcas o personajes de otros.</span>
        </label>

        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</p>}
        <button
          onClick={() => {
            if (!document.getElementById("own")?.checked) return setMsg({ ok: false, text: "Confirmá que las imágenes son tuyas." });
            submit();
          }}
          disabled={!ready || busy}
          className="w-full rounded-xl bg-gradient-to-r from-lime-400 to-emerald-600 py-3 font-extrabold text-slate-900 disabled:opacity-50"
        >
          {busy ? "Mandando…" : uploading ? "Esperá que terminen de subir…" : items.length < MIN ? `Faltan ${MIN - items.length} figuritas como mínimo` : "Mandar a revisión"}
        </button>
      </div>
    </div>
  );
}

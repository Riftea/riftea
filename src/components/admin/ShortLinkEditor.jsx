"use client";
// Nombre corto de una página (solo superadmin): riftea.com/<nombre>. Vacío = usa el automático (/s/…).
import { useEffect, useState } from "react";

export default function ShortLinkEditor({ path }) {
  const [slug, setSlug] = useState("");
  const [saved, setSaved] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState({ image: "", title: "", description: "" });
  const [savedMeta, setSavedMeta] = useState("");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!path) return;
    fetch(`/api/admin/short?path=${encodeURIComponent(path)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setSlug(j.slug || "");
          setSaved(j.slug || "");
          const m = { image: j.meta?.image || "", title: j.meta?.title || "", description: j.meta?.description || "" };
          setMeta(m);
          setSavedMeta(JSON.stringify(m));
        }
      })
      .catch(() => {});
  }, [path]);

  async function save(value) {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/admin/short", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, slug: value, meta }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: j.error || "No se pudo guardar" });
    setSlug(j.slug || "");
    setSaved(j.slug || "");
    const m = { image: j.meta?.image || "", title: j.meta?.title || "", description: j.meta?.description || "" };
    setMeta(m);
    setSavedMeta(JSON.stringify(m));
    setMsg({ ok: true, text: j.slug ? `Listo: riftea.com/${j.slug}` : "Nombre quitado: se comparte con el link automático." });
  }

  async function upload(file) {
    if (!file) return;
    setUploading(true);
    setMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/api/uploads", { method: "POST", body: fd }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setUploading(false);
    if (!r?.ok || !j?.url) return setMsg({ ok: false, text: j?.error || "No se pudo subir la imagen" });
    setMeta((m) => ({ ...m, image: j.url }));
  }

  const dirty = slug !== saved || JSON.stringify(meta) !== savedMeta;

  if (!path) return null;
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold">🔗 Link corto para compartir</div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted">riftea.com/</span>
        <input
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30))}
          placeholder="ludo"
          className="min-w-0 flex-1 rounded-lg border border-line bg-card px-3 py-2 text-sm"
        />
        <button type="button" onClick={() => save(slug)} disabled={busy || !dirty || (!slug && !!meta.image)} className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "…" : "Guardar"}
        </button>
        {saved && (
          <button type="button" onClick={() => save("")} disabled={busy} className="rounded-lg px-2 text-xs text-red-700 hover:underline dark:text-red-300">
            Quitar
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted">El botón Compartir usa este link. Sin nombre, sale uno automático tipo riftea.com/s/k7p2.</p>
      {slug && (
        <div className="mt-2 space-y-1.5 rounded-lg border border-dashed border-line p-2">
          <div className="text-xs font-semibold">🖼 Tarjeta al compartir (opcional)</div>
          <p className="text-[11px] text-muted">Lo que se ve en WhatsApp al pegar riftea.com/{slug}: por ejemplo tu flyer. Sin imagen, se ve la tapa del contenido.</p>
          <div className="flex items-center gap-2">
            {meta.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={meta.image} alt="" className="h-16 w-16 rounded-md object-cover ring-1 ring-line" />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded-md bg-hover text-xl">🖼</div>
            )}
            <label className="cursor-pointer rounded-lg bg-hover px-3 py-2 text-xs font-semibold ring-1 ring-line">
              {uploading ? "Subiendo…" : meta.image ? "Cambiar imagen" : "Subir imagen"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
            </label>
            {meta.image && (
              <button type="button" onClick={() => setMeta({ image: "", title: "", description: "" })} className="text-xs text-red-700 hover:underline dark:text-red-300">
                Sacar
              </button>
            )}
          </div>
          {meta.image && (
            <>
              <input
                value={meta.title}
                onChange={(e) => setMeta((m) => ({ ...m, title: e.target.value.slice(0, 90) }))}
                placeholder="Título (ej: 🎁 Ludo Burbuja GRATIS por Navidad)"
                className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm"
              />
              <input
                value={meta.description}
                onChange={(e) => setMeta((m) => ({ ...m, description: e.target.value.slice(0, 200) }))}
                placeholder="Texto (ej: Usá el código LUDOBUR y jugá con amigos)"
                className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm"
              />
            </>
          )}
          <p className="text-[11px] text-muted">Después tocá Guardar.</p>
        </div>
      )}
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-800 dark:text-emerald-200" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </div>
  );
}

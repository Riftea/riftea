"use client";
// Nombre corto de una página (solo superadmin): riftea.com/<nombre>. Vacío = usa el automático (/s/…).
import { useEffect, useState } from "react";

export default function ShortLinkEditor({ path }) {
  const [slug, setSlug] = useState("");
  const [saved, setSaved] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!path) return;
    fetch(`/api/admin/short?path=${encodeURIComponent(path)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setSlug(j.slug || "");
          setSaved(j.slug || "");
        }
      })
      .catch(() => {});
  }, [path]);

  async function save(value) {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/admin/short", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, slug: value }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: j.error || "No se pudo guardar" });
    setSlug(j.slug || "");
    setSaved(j.slug || "");
    setMsg({ ok: true, text: j.slug ? `Listo: riftea.com/${j.slug}` : "Nombre quitado: se comparte con el link automático." });
  }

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
        <button type="button" onClick={() => save(slug)} disabled={busy || slug === saved} className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "…" : "Guardar"}
        </button>
        {saved && (
          <button type="button" onClick={() => save("")} disabled={busy} className="rounded-lg px-2 text-xs text-red-700 hover:underline dark:text-red-300">
            Quitar
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted">El botón Compartir usa este link. Sin nombre, sale uno automático tipo riftea.com/s/k7p2.</p>
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-800 dark:text-emerald-200" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </div>
  );
}

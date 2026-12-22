"use client";
// Código para desbloquear gratis este contenido (solo superadmin). Si hay código, en la página de
// compra aparece "¿Tenés un código?". Vacío = sin código.
import { useEffect, useState } from "react";

export default function UnlockCodeEditor({ productId, onChange }) {
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!productId) return;
    fetch(`/api/admin/products/${productId}/unlock-code`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setCode(j.code || "");
          setSaved(j.code || "");
        }
      })
      .catch(() => {});
  }, [productId]);

  async function save(value) {
    setBusy(true);
    setMsg(null);
    const r = await fetch(`/api/admin/products/${productId}/unlock-code`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: value }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: j.error || "No se pudo guardar" });
    setCode(j.code || "");
    setSaved(j.code || "");
    setMsg({ ok: true, text: j.code ? `Listo: con "${j.code}" se desbloquea gratis.` : "Código quitado." });
    onChange?.(j.code || "");
  }

  if (!productId) return <p className="text-xs text-muted">🔑 El código para desbloquear gratis se carga después de publicar el contenido.</p>;

  return (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold">🔑 Código para desbloquear gratis</div>
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/g, "").slice(0, 24))}
          placeholder="Ej: AMIGOS"
          className="min-w-0 flex-1 rounded-lg border border-line bg-card px-3 py-2 text-sm font-mono uppercase tracking-wide"
        />
        <button
          type="button"
          onClick={() => save(code)}
          disabled={busy || code === saved}
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? "…" : "Guardar"}
        </button>
        {saved && (
          <button type="button" onClick={() => save("")} disabled={busy} className="rounded-lg px-2 text-xs text-red-700 hover:underline dark:text-red-300">
            Quitar
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted">
        Quien lo escriba en “¿Tenés un código?” lo desbloquea gratis (sin tickets ni ganancia), y aparece en la lista de abajo para que puedas quitárselo.
      </p>
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-800 dark:text-emerald-200" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </div>
  );
}

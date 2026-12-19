"use client";
// Calificar un contenido (1 a 5 estrellas).
// Solo aparece habilitado para quien lo tiene y ya lo usó (leyó hasta el final, jugó, descargó).
import { useCallback, useEffect, useState } from "react";

const NEED_TEXT = {
  READ_COMPLETE: "Leelo hasta la última hoja y vas a poder calificarlo.",
  PLAYED: "Jugalo una vez y vas a poder calificarlo.",
  DOWNLOADED: "Descargalo o abrilo y vas a poder calificarlo.",
};

export default function RateBox({ productId, compact = false, onRated, refreshKey = 0 }) {
  const [st, setSt] = useState(null);
  const [hover, setHover] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/products/${productId}/reviews`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) setSt(j);
    } catch {}
  }, [productId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (!st || !st.owned) return null;

  async function rate(n) {
    if (busy || !st.canRate) return;
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch(`/api/products/${productId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: n }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo guardar");
      setSt((s) => ({ ...s, mine: j.mine, avg: j.avg, count: j.count }));
      setMsg("¡Gracias por calificar!");
      onRated?.(n);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  const shown = hover || st.mine || 0;
  return (
    <div className={compact ? "" : "rounded-xl border border-line bg-card p-3"}>
      {!compact && (
        <div className="text-xs font-semibold text-muted">{st.mine ? "Tu calificación" : "¿Qué te pareció?"}</div>
      )}
      <div className="mt-1 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            disabled={!st.canRate || busy}
            onMouseEnter={() => st.canRate && setHover(n)}
            onClick={() => rate(n)}
            aria-label={`${n} estrella${n > 1 ? "s" : ""}`}
            className={`text-2xl leading-none transition-transform ${st.canRate ? "hover:scale-125" : "cursor-not-allowed opacity-40"} ${
              n <= shown ? "text-amber-400" : "text-zinc-300 dark:text-zinc-600"
            }`}
          >
            ★
          </button>
        ))}
      </div>
      {!st.canRate && <p className="mt-1 text-xs text-muted">{NEED_TEXT[st.need] || NEED_TEXT.DOWNLOADED}</p>}
      {msg && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">{msg}</p>}
    </div>
  );
}

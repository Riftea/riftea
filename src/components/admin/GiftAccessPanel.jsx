"use client";
import UnlockCodeEditor from "@/components/admin/UnlockCodeEditor";
import ShortLinkEditor from "@/components/admin/ShortLinkEditor";
// Superadmin: desbloquea un contenido para otro usuario (socio, prueba).
// No es una venta: no suma ganancias al creador ni da tickets.
import { useCallback, useEffect, useState } from "react";

export default function GiftAccessPanel({ productId }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [matches, setMatches] = useState([]); // usuarios registrados que coinciden con lo escrito
  const [showList, setShowList] = useState(false);

  // Buscar usuarios mientras escribe (nombre o mail), igual que en "Generar múltiples"
  useEffect(() => {
    const q = email.trim();
    if (!open || q.length < 2) {
      setMatches([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/admin/usuarios?lite=1&search=${encodeURIComponent(q)}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        const j = await r.json().catch(() => ({}));
        setMatches(Array.isArray(j?.users) ? j.users.slice(0, 8) : []);
      } catch {}
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [email, open]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/products/${productId}/gift`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    setList(r.ok ? j.items || [] : []);
  }, [productId]);

  useEffect(() => {
    if (open && list === null) load();
  }, [open, list, load]);

  async function give(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`/api/admin/products/${productId}/gift`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "No se pudo desbloquear");
      setMsg({ ok: true, text: "Listo: ya lo tiene en Mis compras y le llegó un aviso." });
      setEmail("");
      load();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function revoke(item) {
    if (!window.confirm(`¿Quitarle el acceso a ${item.email}?`)) return;
    const r = await fetch(`/api/admin/products/${productId}/gift`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purchaseId: item.purchaseId }),
    });
    if (r.ok) load();
    else setMsg({ ok: false, text: "No se pudo quitar el acceso" });
  }

  return (
    <div className="rounded-xl border border-violet-400/40 bg-violet-500/10 p-3 space-y-2">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-xs font-semibold text-violet-800 dark:text-violet-200">🎁 Regalar acceso · 🔑 código · 🔗 link corto</span>
        <span className="text-xs text-violet-800 dark:text-violet-200">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <>
          <div className="rounded-lg bg-card p-2">
            <UnlockCodeEditor productId={productId} />
          </div>
          <div className="rounded-lg bg-card p-2">
            <ShortLinkEditor path={`/marketplace/${productId}`} />
          </div>
          <p className="text-xs text-muted">
            Lo desbloquea gratis para probarlo. No cuenta como venta: no le suma ganancias al creador ni da tickets.
          </p>
          <form onSubmit={give} className="flex gap-2">
            <input
              type="text"
              inputMode="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setShowList(true);
                setMsg(null);
              }}
              onFocus={() => setShowList(true)}
              onBlur={() => setTimeout(() => setShowList(false), 150)}
              placeholder="Buscá por nombre o mail"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-lg border border-line bg-card px-3 py-2 text-sm"
            />

            <button
              disabled={busy}
              className="shrink-0 rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              {busy ? "…" : "Desbloquear"}
            </button>
          </form>
            {showList && matches.length > 0 && (
              <ul className="max-h-64 overflow-y-auto rounded-xl border border-line bg-white text-zinc-900 shadow-lg dark:bg-zinc-900 dark:text-white">
                {matches.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setEmail(u.email || "");
                        setShowList(false);
                      }}
                      className="block w-full border-b border-line px-3 py-2 text-left last:border-b-0 hover:bg-violet-500/15"
                    >
                      <span className="block text-sm font-semibold ">{u.name || "(sin nombre)"}</span>
                      <span className="block truncate text-xs text-muted">{u.email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {msg && (
            <p className={`text-xs ${msg.ok ? "text-emerald-800 dark:text-emerald-200" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>
          )}
          {list && list.length > 0 && !(showList && matches.length > 0) && (
            <ul className="space-y-1 text-xs">
              {list.map((it) => (
                <li key={it.purchaseId} className="flex items-center justify-between gap-2 rounded-lg bg-card px-2 py-1.5">
                  <span className="truncate">
                    {it.email}
                    {it.viaCode && <span className="ml-1 rounded bg-violet-500/15 px-1 text-[10px] font-semibold">🔑 con código</span>}
                  </span>
                  <button onClick={() => revoke(it)} className="shrink-0 text-red-700 hover:underline dark:text-red-300">
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

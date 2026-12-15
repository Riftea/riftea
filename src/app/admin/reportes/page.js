"use client";
// /admin/reportes → denuncias de sorteos y mensajes de soporte (admin y superadmin)
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";

const CAT = {
  fraude: "Posible fraude",
  premio: "Premio",
  contenido: "Contenido inapropiado",
  pago: "Pagos",
  tecnico: "Problema técnico",
  abuso: "Abuso",
  general: "General",
  otro: "Otro",
};

function fmt(d) {
  try {
    return new Date(d).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

export default function ReportesPage() {
  const { data: session, status } = useSession();
  const role = String(session?.user?.role || "").toUpperCase();
  const allowed = role === "ADMIN" || role === "SUPERADMIN";
  const [tab, setTab] = useState("OPEN");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/reports?status=${tab}`, { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo cargar");
      setItems(j.items || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  const PRIOS = [
    ["URGENTE", "🔴 Urgente", "bg-red-500/20 text-red-800 dark:text-red-200"],
    ["ALTA", "🟠 Alta", "bg-orange-500/20 text-orange-800 dark:text-orange-200"],
    ["NORMAL", "⚪ Normal", "bg-hover text-fg/85"],
    ["BAJA", "🔵 Baja", "bg-sky-500/15 text-sky-800 dark:text-sky-200"],
  ];
  async function setPriority(id, priority) {
    setItems((prev) => prev.map((r) => (r.id === id ? { ...r, priority } : r)));
    await fetch(`/api/admin/reports/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priority }),
    }).catch(() => {});
  }

  async function mark(id, next) {
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      const res = await fetch(`/api/admin/reports/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) setItems((prev) => prev.filter((r) => r.id !== id));
    } finally {
      setBusy((b) => ({ ...b, [id]: false }));
    }
  }

  if (status === "loading") return <div className="min-h-screen pt-24 text-center text-muted">Cargando…</div>;
  if (!allowed) return <div className="min-h-screen pt-24 text-center text-muted">No tenés acceso a esta sección.</div>;

  return (
    <div className="min-h-screen bg-app app-glow text-fg pt-24 pb-16">
      <div className="max-w-4xl mx-auto px-4 space-y-6">
        <h1 className="text-3xl font-bold text-fg">🚩 Denuncias y ayuda</h1>

        <div className="flex gap-2">
          {[
            ["OPEN", "Abiertas"],
            ["RESOLVED", "Resueltas"],
          ].map(([v, t]) => (
            <button
              key={v}
              onClick={() => setTab(v)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold ${
                tab === v ? "bg-orange-500 text-white shadow-sm" : "bg-card ring-1 ring-line text-muted hover:text-fg"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {loading && <p className="text-muted">Cargando…</p>}
        {error && <p className="text-red-700 dark:text-red-300">{error}</p>}
        {!loading && !error && items.length === 0 && (
          <p className="text-muted">{tab === "OPEN" ? "No hay nada pendiente. 🎉" : "Todavía no hay resueltas."}</p>
        )}

        <div className="space-y-3">
          {items.map((r) => (
            <div key={r.id} className="rounded-xl border border-line bg-card p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`px-2 py-0.5 rounded-full font-semibold ${r.kind === "SUPPORT" ? "bg-sky-500/20 text-sky-800 dark:text-sky-200" : "bg-red-500/20 text-red-800 dark:text-red-200"}`}>
                  {r.kind === "SUPPORT" ? "Ayuda" : "Denuncia"}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-hover text-fg/85">{CAT[r.category] || r.category}</span>
                <select
                  value={r.priority || "NORMAL"}
                  onChange={(e) => setPriority(r.id, e.target.value)}
                  className={`rounded-full border-0 px-2 py-0.5 text-xs font-semibold ${(PRIOS.find((p) => p[0] === (r.priority || "NORMAL")) || PRIOS[2])[2]}`}
                  title="Prioridad (la define el admin)"
                >
                  {PRIOS.map(([v, label]) => (
                    <option key={v} value={v}>{label}</option>
                  ))}
                </select>
                <span className="text-subtle ml-auto">{fmt(r.createdAt)}</span>
              </div>
              {r.subject && <div className="font-semibold text-fg">{r.subject}</div>}
              {r.raffleId && (
                <Link href={`/sorteo/${r.raffleId}`} className="text-sm text-amber-800 dark:text-amber-200 underline">
                  Sorteo: {r.raffleTitle}
                </Link>
              )}
              <p className="text-fg text-sm whitespace-pre-wrap">{r.message}</p>
              {r.contactEmail && <p className="text-xs text-muted">Contacto: {r.contactEmail}</p>}
              <div className="pt-1">
                <button
                  onClick={() => mark(r.id, tab === "OPEN" ? "RESOLVED" : "OPEN")}
                  disabled={busy[r.id]}
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                >
                  {tab === "OPEN" ? "✓ Marcar resuelta" : "Reabrir"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

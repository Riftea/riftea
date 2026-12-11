"use client";
// /admin/retiros → pedidos de transferencia del saldo de referidos
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { formatARS } from "@/lib/commerce";

export default function RetirosPage() {
  const { data: session, status } = useSession();
  const role = String(session?.user?.role || "").toUpperCase();
  const allowed = role === "ADMIN" || role === "SUPERADMIN";
  const [tab, setTab] = useState("PENDING");
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState({});
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/withdrawals?status=${tab}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setItems(j.items || []);
  }, [tab]);
  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  async function resolve(it, st) {
    const note = st === "REJECTED" ? window.prompt("Motivo (lo ve el usuario):", "El titular de la cuenta no coincide con el DNI") : null;
    if (st === "REJECTED" && note === null) return;
    setBusy((b) => ({ ...b, [it.id]: true }));
    await fetch(`/api/admin/withdrawals/${it.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: st, note }),
    });
    setBusy((b) => ({ ...b, [it.id]: false }));
    load();
  }

  if (status === "loading") return <div className="min-h-screen pt-24 text-center text-white/70">Cargando…</div>;
  if (!allowed) return <div className="min-h-screen pt-24 text-center text-white/70">No tenés acceso.</div>;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-gray-900 to-zinc-900 pt-24 pb-16 text-white">
      <div className="max-w-4xl mx-auto px-4 space-y-6">
        <h1 className="text-3xl font-bold">💸 Transferencias de saldo</h1>
        <p className="text-sm text-white/60">
          Antes de transferir, verificá que el titular de la cuenta coincida con el DNI del usuario. Después marcá como pagado.
        </p>
        <div className="flex gap-2">
          {[
            ["PENDING", "Pendientes"],
            ["PAID", "Pagadas"],
            ["REJECTED", "Rechazadas"],
          ].map(([v, t]) => (
            <button key={v} onClick={() => setTab(v)} className={`px-4 py-2 rounded-lg text-sm font-semibold ${tab === v ? "bg-white text-slate-900" : "bg-white/10"}`}>
              {t}
            </button>
          ))}
        </div>
        {items.length === 0 && <p className="text-white/60">No hay nada acá.</p>}
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.id} className="rounded-xl bg-white/5 ring-1 ring-white/10 p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-2xl font-extrabold font-mono">{formatARS(it.amountCents)}</span>
                <span className="text-sm text-white/70">{it.user?.name} · {it.user?.email}</span>
                <span className="ml-auto text-xs text-white/50">{new Date(it.createdAt).toLocaleString("es-AR")}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span>Cuenta: <code className="rounded bg-white/10 px-2 py-0.5">{it.payoutAccount}</code></span>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(it.payoutAccount || "");
                    setCopied(it.id);
                    setTimeout(() => setCopied(""), 1500);
                  }}
                  className="text-xs underline"
                >
                  {copied === it.id ? "¡Copiada!" : "Copiar"}
                </button>
                <span className="text-white/60">Titular: {it.user?.holder || "—"} · DNI {it.user?.dniMasked || "—"}</span>
              </div>
              {it.note && <p className="text-xs text-white/60">Nota: {it.note}</p>}
              {tab === "PENDING" && (
                <div className="flex gap-2 pt-1">
                  <button onClick={() => resolve(it, "PAID")} disabled={busy[it.id]} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold disabled:opacity-50">
                    ✓ Ya transferí
                  </button>
                  <button onClick={() => resolve(it, "REJECTED")} disabled={busy[it.id]} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm disabled:opacity-50">
                    Rechazar (devuelve el saldo)
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

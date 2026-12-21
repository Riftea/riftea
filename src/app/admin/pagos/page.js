"use client";
// Pagos por transferencia para confirmar (solo superadmin).
// Aprobar solo cuando la plata entró de verdad a la cuenta (no alcanza con la captura del comprobante).
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

const fmt = (c) => `$${(c / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PagosPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/transfers", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    setItems(j.ok ? j.items : []);
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") {
      router.replace("/admin");
      return;
    }
    load();
  }, [status, session?.user?.role, router, load]);

  async function act(p, action) {
    const q =
      action === "approve"
        ? `¿Confirmás que entraron ${fmt(p.amountCents)} de ${p.buyer?.email}? Se le entrega la compra.`
        : `¿Rechazar el pedido ${p.code}? Al comprador le llega un aviso.`;
    if (!window.confirm(q)) return;
    setBusy(p.id);
    setMsg("");
    const r = await fetch(`/api/admin/transfers/${p.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    setMsg(r.ok ? (action === "approve" ? "Aprobado: ya tiene su compra." : "Rechazado.") : j.error || "No se pudo");
    load();
  }

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-4">
        <div>
          <Link href="/admin" className="text-sm text-muted hover:underline">← Panel</Link>
          <h1 className="mt-2 text-3xl font-extrabold">Pagos por confirmar</h1>
          <p className="text-sm text-muted">
            Aprobá solo cuando veas la plata en tu cuenta, con el <b>monto exacto con centavos</b>. No alcanza con la captura del comprobante.
          </p>
        </div>
        {msg && <p className="rounded-xl bg-hover p-3 text-sm">{msg}</p>}
        {!items ? (
          <p className="text-muted">Cargando…</p>
        ) : items.length === 0 ? (
          <p className="rounded-2xl border border-line bg-card p-5 text-muted">No hay pagos pendientes.</p>
        ) : (
          items.map((p) => (
            <div key={p.id} className={`rounded-2xl border bg-card p-4 space-y-2 ${p.sent ? "border-amber-400/60" : "border-line"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-2xl font-extrabold tabular-nums">{fmt(p.amountCents)}</div>
                  <div className="truncate text-sm">{p.buyer?.name || "(sin nombre)"} · <span className="text-muted">{p.buyer?.email}</span></div>
                  <div className="text-xs text-muted">
                    Pedido {p.code} · {new Date(p.createdAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
                  </div>
                </div>
                {p.sent ? (
                  <span className="shrink-0 rounded-full bg-amber-400/20 px-2.5 py-1 text-xs font-bold text-amber-800 dark:text-amber-200">Avisó que pagó</span>
                ) : (
                  <span className="shrink-0 rounded-full bg-hover px-2.5 py-1 text-xs text-muted">Sin avisar</span>
                )}
              </div>
              <div className="text-sm text-muted">
                {p.items.map((it, k) => (
                  <div key={k}>{it.quantity > 1 ? `${it.quantity} × ` : ""}{it.title}</div>
                ))}
              </div>
              {p.receipts > 0 && (
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: p.receipts }, (_, n) => (
                    <a
                      key={n}
                      href={`/api/admin/transfers/${p.id}/receipt?n=${n}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-sky-500/15 px-3 py-1.5 text-sm font-semibold text-sky-800 dark:text-sky-200 hover:bg-sky-500/25"
                    >
                      📎 Ver comprobante{p.receipts > 1 ? ` ${n + 1}` : ""}
                    </a>
                  ))}
                  <span className="self-center text-xs text-muted">Una captura se puede falsificar: aprobá solo si la plata entró.</span>
                </div>
              )}
              <div className="flex gap-2 pt-1">
                <button disabled={busy === p.id} onClick={() => act(p, "approve")} className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                  ✓ Entró, aprobar
                </button>
                <button disabled={busy === p.id} onClick={() => act(p, "reject")} className="rounded-xl bg-hover px-4 py-2.5 font-semibold hover:opacity-90 disabled:opacity-50">
                  Rechazar
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

"use client";
// Ventas del mes con el reparto de cada una (solo superadmin).
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

const money = (c) => `$${Math.round((Number(c) || 0) / 100).toLocaleString("es-AR")}`;

function shiftMonth(key, delta) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const monthLabel = (key) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: "UTC" });
};

function Stat({ label, value, sub, tone = "" }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`text-xl font-extrabold tabular-nums ${tone}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted">{sub}</div>}
    </div>
  );
}

export default function VentasAdminPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [month, setMonth] = useState(null);
  const [data, setData] = useState(null);

  const load = useCallback(async (m) => {
    setData(null);
    const r = await fetch(`/api/admin/sales${m ? `?month=${m}` : ""}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (j.ok) {
      setData(j);
      setMonth(j.month);
    } else setData({ items: [], totals: null });
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") {
      router.replace("/admin");
      return;
    }
    load(null);
  }, [status, session?.user?.role, router, load]);

  const T = data?.totals;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-5xl px-4 py-8 space-y-5">
        <div>
          <Link href="/admin" className="text-sm text-muted hover:underline">← Panel</Link>
          <h1 className="mt-2 text-3xl font-extrabold">Ventas</h1>
          <p className="text-sm text-muted">
            Cada venta aprobada y cómo se reparte. El pozo es lo reservado por los tickets de regalo: lo que nunca se juega en un sorteo queda para Riftea.
          </p>
        </div>

        {month && (
          <div className="flex items-center gap-2">
            <button onClick={() => load(shiftMonth(month, -1))} className="h-9 w-9 rounded-full bg-hover font-bold">‹</button>
            <span className="min-w-40 text-center font-bold capitalize">{monthLabel(month)}</span>
            <button onClick={() => load(shiftMonth(month, 1))} className="h-9 w-9 rounded-full bg-hover font-bold">›</button>
          </div>
        )}

        {!data && <p className="text-muted">Cargando…</p>}

        {T && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Vendido" value={money(T.total)} sub={`${T.count} ${T.count === 1 ? "venta" : "ventas"}`} />
            <Stat label="Vendedores" value={money(T.seller)} />
            <Stat label="Referidos" value={money(T.referral)} />
            <Stat label="Pozo reservado" value={money(T.pot)} sub={`${money(T.potUsed)} ya jugado`} />
            <Stat label="Riftea" value={money(T.riftea)} tone="text-emerald-600 dark:text-emerald-400" />
            <Stat label="Riftea + pozo sin jugar" value={money(T.riftea + T.pot - T.potUsed)} sub="si nadie más usa sus tickets" />
          </div>
        )}

        {data && data.items.length === 0 && <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">No hubo ventas este mes.</p>}

        {data && data.items.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border border-line bg-card">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-hover text-left text-xs text-muted">
                <tr>
                  <th className="px-3 py-2">Fecha</th>
                  <th className="px-3 py-2">Compra</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">Vendedor</th>
                  <th className="px-3 py-2 text-right">Referido</th>
                  <th className="px-3 py-2 text-right">Pozo</th>
                  <th className="px-3 py-2 text-right">Riftea</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id} className="border-t border-line align-top">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">
                      {new Date(s.date).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      <div>{s.method}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold">{s.products}</div>
                      <div className="text-xs text-muted">
                        Compró {s.buyer} · #{s.code}
                        {s.sellers && <> · vende {s.sellers}</>}
                        {s.referrer && <> · referido {s.referrer}</>}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{money(s.total)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.seller ? money(s.seller) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.referral ? money(s.referral) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {money(s.pot)}
                      {s.pot > 0 && <div className="text-[11px] text-muted">{money(s.potUsed)} jugado</div>}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{money(s.riftea)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

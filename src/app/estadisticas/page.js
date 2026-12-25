"use client";
// /estadisticas → números de la plataforma (solo superadmin): ventas, usuarios, sorteos, figuritas
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

const pesos = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;
const num = (n) => Math.round(Number(n) || 0).toLocaleString("es-AR");
const dayLabel = (k) => {
  const [, m, d] = k.split("-");
  return `${Number(d)}/${Number(m)}`;
};

function Delta({ now, prev }) {
  if (prev === undefined || prev === null) return null;
  if (!prev && !now) return <span className="text-xs text-muted">sin cambios</span>;
  if (!prev) return <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">▲ nuevo</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  if (pct === 0) return <span className="text-xs text-muted">= igual</span>;
  return (
    <span className={`text-xs font-semibold ${pct > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
      {pct > 0 ? "▲" : "▼"} {Math.abs(pct)}% <span className="font-normal text-muted">vs. antes</span>
    </span>
  );
}

function Kpi({ label, value, k, money, hint }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-2xl font-black tabular-nums md:text-3xl">{money ? pesos(k?.now) : value ?? num(k?.now)}</div>
      <div className="mt-1 min-h-4">{k && "prev" in k ? <Delta now={k.now} prev={k.prev} /> : hint ? <span className="text-xs text-muted">{hint}</span> : null}</div>
    </div>
  );
}

// Barras por día (una sola serie), con globito al pasar el dedo o el mouse
function DayBars({ data, field, money, color = "#ff6a00", height = 160 }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => d[field]));
  const total = data.reduce((s, d) => s + d[field], 0);
  const n = data.length;
  const gap = n > 40 ? 1 : 2;
  const ticks = [0, Math.floor(n / 2), n - 1];
  return (
    <div className="relative">
      <div className="relative flex items-end" style={{ height, gap }} onMouseLeave={() => setHover(null)}>
        {/* línea de base y mitad, apenas visibles */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-line" />
        {data.map((d, i) => {
          const h = d[field] ? Math.max(3, (d[field] / max) * (height - 8)) : 0;
          return (
            <div key={d.day} className="relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}>
              <div
                className="w-full rounded-t-[4px] transition-opacity"
                style={{ height: h, background: color, opacity: hover === null || hover === i ? 1 : 0.45 }}
              />
            </div>
          );
        })}
        {hover !== null && data[hover] && (
          <div
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
            style={{ left: `${((hover + 0.5) / n) * 100}%` }}
          >
            <div className="font-semibold">{dayLabel(data[hover].day)}</div>
            <div>{money ? pesos(data[hover][field]) : num(data[hover][field])}</div>
          </div>
        )}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        {ticks.map((t) => (
          <span key={t}>{data[t] ? dayLabel(data[t].day) : ""}</span>
        ))}
      </div>
      <div className="sr-only">
        Total {money ? pesos(total) : num(total)}. {data.map((d) => `${dayLabel(d.day)}: ${money ? pesos(d[field]) : d[field]}`).join(", ")}
      </div>
    </div>
  );
}

function Panel({ title, right, children }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4 md:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-bold">{title}</h2>
        {right && <span className="text-sm text-muted">{right}</span>}
      </div>
      {children}
    </section>
  );
}

const TYPE = { GAME: "Juego", EBOOK: "Libro", KIDS_BOOK: "Libro infantil", PDF_COURSE: "Curso", PHOTO: "Imágenes", TICKET: "Tickets" };

export default function EstadisticasPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") return router.push("/auth/signin");
    if (!isSuper) return router.replace("/perfil");
    let alive = true;
    setError("");
    fetch(`/api/admin/stats?days=${days}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (!j.ok) throw new Error(j.error || "No se pudieron cargar las estadísticas");
        setData(j);
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [status, isSuper, days, router]);

  const k = data?.kpis;
  const s = data?.series || [];
  const maxProd = Math.max(1, ...(data?.topProducts || []).map((p) => p.revenue));
  const maxRaf = Math.max(1, ...(data?.topRaffles || []).map((r) => r.chances));

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-4xl font-black tracking-tight">Estadísticas</h1>
            <p className="text-sm text-muted">Cómo viene Riftea · comparado con el período anterior</p>
          </div>
          <div className="flex rounded-xl border border-line bg-card p-1">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${days === d ? "bg-orange-500 text-white" : "text-muted hover:text-fg"}`}
              >
                {d} días
              </button>
            ))}
          </div>
        </div>

        {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}
        {!data && !error && <div className="h-64 animate-pulse rounded-2xl bg-hover" />}

        {data && (
          <>
            {/* Plata */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label="Ingresos" k={k.revenue} money />
              <Kpi label="Ventas" k={k.sales} />
              <Kpi label="Compra promedio" k={k.avgTicket} money />
              <Kpi label="Desbloqueos con código" k={k.freeUnlocks} />
            </div>

            <Panel title="Ingresos por día" right={pesos(k.revenue.now)}>
              <DayBars data={s} field="revenue" money />
            </Panel>

            {/* Gente */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label="Usuarios nuevos" k={k.newUsers} />
              <Kpi label="Usuarios activos" k={k.activeUsers} hint={`entraron en ${days} días`} />
              <Kpi label="Usuarios en total" k={k.usersTotal} hint="desde el inicio" />
              <Kpi label="Chances jugadas" k={k.chances} />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Panel title="Usuarios nuevos por día" right={num(k.newUsers.now)}>
                <DayBars data={s} field="users" height={120} />
              </Panel>
              <Panel title="Chances jugadas por día" right={num(k.chances.now)}>
                <DayBars data={s} field="chances" height={120} />
              </Panel>
            </div>

            {/* Sorteos y figuritas */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label="Sorteos activos" k={k.activeRaffles} hint="ahora" />
              <Kpi label="Sorteos sorteados" k={k.drawn} hint={`en ${days} días`} />
              <Kpi label="Sobres abiertos" k={k.packsOpened} />
              <Kpi label="Sobres ganados" k={k.packsEarned} hint={`en ${days} días`} />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Panel title="Lo más vendido" right={`${days} días`}>
                {data.topProducts.length ? (
                  <ul className="space-y-2.5">
                    {data.topProducts.map((p) => (
                      <li key={p.id}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <Link href={`/marketplace/${p.id}`} className="min-w-0 truncate font-semibold hover:underline">
                            {p.title}
                          </Link>
                          <span className="shrink-0 tabular-nums">{pesos(p.revenue)}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-hover">
                            <div className="h-full rounded-full bg-orange-500" style={{ width: `${(p.revenue / maxProd) * 100}%` }} />
                          </div>
                          <span className="w-28 shrink-0 text-right text-xs text-muted">
                            {TYPE[p.type] || "Contenido"} · {p.units} {p.units === 1 ? "venta" : "ventas"}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-6 text-center text-sm text-muted">Sin ventas en este período.</p>
                )}
              </Panel>

              <Panel title="Sorteos con más chances" right={`${days} días`}>
                {data.topRaffles.length ? (
                  <ul className="space-y-2.5">
                    {data.topRaffles.map((r) => (
                      <li key={r.id}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <Link href={`/sorteo/${r.id}`} className="min-w-0 truncate font-semibold hover:underline">
                            {r.title}
                          </Link>
                          <span className="shrink-0 tabular-nums">{num(r.chances)}</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-hover">
                          <div className="h-full rounded-full bg-orange-500" style={{ width: `${(r.chances / maxRaf) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-6 text-center text-sm text-muted">Nadie jugó chances en este período.</p>
                )}
              </Panel>
            </div>

            <p className="text-center text-xs text-muted">
              Ingresos = compras aprobadas con plata (sin desbloqueos con código). Para el reparto de cada venta, mirá{" "}
              <Link href="/admin/ventas" className="underline">
                Ventas
              </Link>
              .
            </p>
          </>
        )}
      </div>
    </div>
  );
}

"use client";
// /ventas → Central de vendedores: mis productos, ventas y totales.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import ProductCover from "@/components/products/ProductCover";
import { formatARS } from "@/lib/commerce";

function fmtDate(d) {
  try {
    return new Date(d).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  } catch {
    return "";
  }
}

export default function VentasPage() {
  const { status } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (status !== "authenticated") return;
    fetch("/api/me/sales", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j?.error || "No se pudieron cargar tus ventas");
        setData(j);
      })
      .catch((e) => setError(e.message));
  }, [status]);

  if (status === "loading") return <div className="min-h-screen pt-24 text-center text-muted">Cargando…</div>;
  if (status !== "authenticated") {
    return (
      <div className="min-h-screen pt-24 text-center text-fg space-y-4">
        <p>Entrá para ver tus ventas.</p>
        <button onClick={() => signIn("google", { callbackUrl: "/ventas" })} className="px-5 py-2 rounded-xl bg-emerald-600 font-semibold">
          Entrar con Google
        </button>
      </div>
    );
  }

  const st = data?.stats || {};
  const cards = [
    { label: "Vendido en total", value: formatARS(st.totalCents || 0), hint: "Bruto, antes de comisiones" },
    { label: "Este mes", value: formatARS(st.monthCents || 0), hint: "Desde el día 1" },
    { label: "Unidades vendidas", value: st.units || 0, hint: `${st.sales || 0} ventas` },
    { label: "Compradores", value: st.buyers || 0, hint: `${st.viaReferral || 0} vinieron por un referido` },
  ];

  return (
    <div className="min-h-screen bg-app app-glow pt-24 pb-16 text-fg">
      <div className="max-w-6xl mx-auto px-4 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold">Mis ventas</h1>
            <p className="text-muted text-sm">Tu contenido digital y quién lo compró.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/referidos" className="px-4 py-2 rounded-xl ring-1 ring-line bg-card hover:bg-hover text-sm font-semibold">
              Mis referidos →
            </Link>
            <Link href="/ventas/publicar" className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-sm font-bold">
              + Publicar contenido
            </Link>
          </div>
        </div>

        {error && <div className="rounded-xl bg-red-500/20 p-3 text-red-900 dark:text-red-100">{error}</div>}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((c) => (
            <div key={c.label} className="rounded-2xl bg-card ring-1 ring-line p-4">
              <div className="text-xs text-muted">{c.label}</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums">{data ? c.value : "…"}</div>
              <div className="text-[11px] text-subtle mt-0.5">{c.hint}</div>
            </div>
          ))}
        </div>

        {/* Mis productos */}
        <section className="space-y-3">
          <h2 className="text-xl font-bold">Mis productos</h2>
          {data && data.products.length === 0 && (
            <div className="rounded-2xl bg-card ring-1 ring-line p-6 text-center text-muted">
              Todavía no publicaste nada.{" "}
              <Link href="/ventas/publicar" className="underline text-emerald-700 dark:text-emerald-300">Publicá tu primer contenido</Link>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {(data?.products || []).map((p) => (
              <div key={p.id} className="flex flex-col">
                <Link href={`/marketplace/${p.id}`} className="relative">
                  <ProductCover product={p} showBadge={false} />
                  <span className="absolute top-2 left-2 flex flex-col items-start gap-1">
                    {p.listingStatus === "PENDING" && (
                      <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-amber-950">⏳ En revisión</span>
                    )}
                    {p.listingStatus === "REJECTED" && (
                      <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">✕ Rechazado</span>
                    )}
                    {p.isPrivate && <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">🔗 Oculto</span>}
                    {!p.isActive && <span className="rounded-full bg-elev px-2 py-0.5 text-[10px] font-bold">Pausado</span>}
                  </span>
                </Link>
                <div className="mt-2 text-sm font-bold leading-snug line-clamp-2">{p.title}</div>
                {p.listingStatus === "REJECTED" && p.listingReason && (
                  <div className="text-[11px] text-red-700 dark:text-red-300 line-clamp-3" title={p.listingReason}>Motivo: {p.listingReason}</div>
                )}
                <div className="text-xs text-muted">
                  {formatARS(p.priceCents)} · {p.sold} {p.sold === 1 ? "vendido" : "vendidos"}
                </div>
                <Link
                  href={`/ventas/publicar?id=${p.id}`}
                  className="mt-2 text-center rounded-lg bg-hover hover:bg-hover px-3 py-1.5 text-sm font-semibold"
                >
                  ✏️ Editar
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Ventas */}
        <section className="space-y-3">
          <h2 className="text-xl font-bold">Ventas recientes</h2>
          {data && data.sales.length === 0 && <p className="text-muted text-sm">Todavía no vendiste nada.</p>}
          <div className="rounded-2xl ring-1 ring-line overflow-hidden divide-y divide-white/5">
            {(data?.sales || []).map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 bg-card px-4 py-3 text-sm">
                <span className="w-20 text-subtle">{fmtDate(s.date)}</span>
                <Link href={`/marketplace/${s.productId}`} className="flex-1 min-w-[10rem] font-semibold hover:underline">
                  {s.productTitle}
                  {s.quantity > 1 ? <span className="text-subtle font-normal"> ×{s.quantity}</span> : null}
                </Link>
                <span className="text-muted">{s.buyer?.name || "Comprador"}</span>
                {s.viaReferral ? (
                  <span className="rounded-full bg-violet-500/20 text-violet-800 dark:text-violet-200 px-2 py-0.5 text-[11px] font-semibold">Por referido</span>
                ) : (
                  <span className="rounded-full bg-hover text-muted px-2 py-0.5 text-[11px]">Directa</span>
                )}
                <span className="w-28 text-right font-semibold tabular-nums">{formatARS(s.amountCents)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

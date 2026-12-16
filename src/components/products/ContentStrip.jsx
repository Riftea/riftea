"use client";
// Contenido digital destacado (portada y Sorteos): tarjetas grandes en grilla; en el celu, fila deslizable.
// Al final, una tarjeta para ver todo o publicar el tuyo, así nunca queda un hueco vacío.
import { useEffect, useState } from "react";
import Link from "next/link";
import ProductCover from "@/components/products/ProductCover";
import { formatARS } from "@/lib/commerce";
import Tikito from "@/components/tikito/Tikito";

// Cuántas columnas ocupa la tarjeta final para completar la fila (sin huecos)
const SPAN_SM = ["sm:col-span-3", "sm:col-span-2", "sm:col-span-1"];
const SPAN_LG = ["lg:col-span-5", "lg:col-span-4", "lg:col-span-3", "lg:col-span-2", "lg:col-span-1"];

export default function ContentStrip({
  title = "Contenido digital",
  subtitle = "Cada compra te regala tickets para los sorteos",
  limit = 10,
}) {
  const [items, setItems] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/products/public?limit=${limit}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => alive && setItems(Array.isArray(d?.items) ? d.items : []))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [limit]);

  if (items && items.length === 0) return null;
  const list = items || Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, skeleton: true }));

  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl md:text-2xl font-extrabold text-fg">{title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        <Link
          href="/marketplace"
          className="shrink-0 rounded-full bg-hover px-3.5 py-1.5 text-sm font-semibold text-fg ring-1 ring-line hover:bg-card"
        >
          Ver todo →
        </Link>
      </div>

      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 scroll-px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-5">
        {list.map((p) =>
          p.skeleton ? (
            <div key={p.id} className="w-40 shrink-0 sm:w-auto">
              <div className="aspect-[2/3] animate-pulse rounded-2xl bg-hover" />
            </div>
          ) : (
            <Link
              key={p.id}
              href={`/marketplace/${p.id}`}
              className="group w-40 shrink-0 snap-start overflow-hidden rounded-2xl bg-elev ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg hover:ring-orange-400/60 sm:w-auto"
            >
              <div className="p-2 pb-0">
                <ProductCover product={p} showBadge={false} />
              </div>
              <div className="p-3">
                <div className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-fg">{p.title}</div>
                <div className="mt-1.5 text-[15px] font-extrabold tabular-nums text-orange-600 dark:text-orange-400">{formatARS(p.priceCents)}</div>
              </div>
            </Link>
          )
        )}

        {/* Cierre: completa la fila con una invitación a publicar (nunca queda un hueco vacío) */}
        {items && (
          <div
            className={`flex w-56 shrink-0 snap-start flex-col items-center justify-center gap-3 rounded-2xl bg-gradient-to-br from-orange-500/10 via-transparent to-violet-500/10 p-5 text-center ring-1 ring-line sm:w-auto sm:flex-row sm:text-left ${
              SPAN_SM[items.length % 3]
            } ${SPAN_LG[items.length % 5]}`}
          >
            <Tikito expr="guino" size={64} />
            <div className="min-w-0">
              <div className="text-base font-bold text-fg">¿Creás contenido?</div>
              <p className="mt-0.5 text-sm text-muted">Publicá tus cursos, libros o plantillas: cada venta le regala tickets al comprador.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                <Link href="/ventas/publicar" className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600">
                  ＋ Publicar
                </Link>
                <Link href="/marketplace" className="rounded-xl bg-hover px-4 py-2 text-sm font-semibold text-fg ring-1 ring-line hover:bg-card">
                  Ver todo
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

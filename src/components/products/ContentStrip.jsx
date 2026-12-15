"use client";
// Fila horizontal de contenido digital (para Explorar y la portada).
import { useEffect, useState } from "react";
import Link from "next/link";
import ProductCover from "@/components/products/ProductCover";
import { formatARS } from "@/lib/commerce";

export default function ContentStrip({ title = "📚 Contenido digital", subtitle = "Cada compra te regala tickets para los sorteos", limit = 12 }) {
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

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl md:text-2xl font-extrabold text-fg">{title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        <Link href="/marketplace" className="shrink-0 text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 dark:hover:text-emerald-200">
          Ver todo →
        </Link>
      </div>
      <div className="flex gap-4 overflow-x-auto pb-3 -mx-4 px-4 scroll-px-4 snap-x">
        {(items || Array.from({ length: 6 }, (_, i) => ({ id: `s${i}` }))).map((p) =>
          items ? (
            <Link key={p.id} href={`/marketplace/${p.id}`} className="group w-32 sm:w-40 shrink-0 snap-start">
              <div className="transition-transform duration-200 group-hover:-translate-y-1">
                <ProductCover product={p} showBadge={false} />
              </div>
              <div className="mt-2 text-sm font-semibold text-fg leading-snug line-clamp-2">{p.title}</div>
              <div className="text-xs text-muted font-semibold tabular-nums">{formatARS(p.priceCents)}</div>
            </Link>
          ) : (
            <div key={p.id} className="w-32 sm:w-40 shrink-0 aspect-[2/3] rounded-xl bg-hover animate-pulse" />
          )
        )}
      </div>
    </section>
  );
}

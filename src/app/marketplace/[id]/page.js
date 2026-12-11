"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import ProductCover from "@/components/products/ProductCover";
import useOwnedProducts from "@/hooks/useOwnedProducts";
import { typeInfo, categoryLabel } from "@/lib/product-catalog";

function formatARS(cents = 0) {
  try {
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })
      .format((Number(cents || 0) / 100));
  } catch {
    return `$ ${(Number(cents || 0) / 100).toFixed(2)}`;
  }
}

export default function MarketplaceProductDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [p, setP] = useState(null);
  const { ticketPrice } = useRaffleConfig();
  const owned = useOwnedProducts();

  useEffect(() => {
    let abort = false;
    (async () => {
      try {
        setLoading(true);
        setErr("");
        const res = await fetch(`/api/products/${id}`, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "No se pudo cargar el producto");
        if (!abort) setP(data);
      } catch (e) {
        if (!abort) setErr(e?.message || "Error");
      } finally {
        if (!abort) setLoading(false);
      }
    })();
    return () => { abort = true; };
  }, [id]);

  function addToCart() {
    try {
      const raw = localStorage.getItem("cart") || "[]";
      const arr = JSON.parse(raw);
      const same = Array.isArray(arr) ? arr.find((x) => x.id === p.id) : null;
      if (!same && Array.isArray(arr) && arr.length > 0 &&
          !window.confirm("Por ahora se compra un producto por vez. ¿Reemplazar el del carrito?")) {
        return;
      }
      const next = same
        ? [{ ...same, quantity: Math.min(50, same.quantity + 1) }]
        : [{ id: p.id, title: p.title, unitPrice: p.priceCents, quantity: 1 }];
      localStorage.setItem("cart", JSON.stringify(next));
      alert("Agregado al carrito.");
      router.push("/marketplace");
    } catch {
      alert("No se pudo agregar al carrito");
    }
  }

  if (loading) return <div className="p-6 text-white">Cargando…</div>;
  if (err) return <div className="p-6 text-red-200">{err}</div>;
  if (!p) return <div className="p-6 text-white">No encontrado</div>;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 text-white">
      <div className="max-w-4xl mx-auto p-6 pt-24 space-y-6">
        <Link href="/marketplace" className="text-sm px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20">
          ← Volver
        </Link>

        <div className="grid sm:grid-cols-[220px_1fr] gap-6 items-start">
        <ProductCover product={p} className="w-48 sm:w-full mx-auto" />
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
          <div className="text-xs opacity-70">
            {typeInfo(p.type).icon} {typeInfo(p.type).label}
            {categoryLabel(p.category) ? ` · ${categoryLabel(p.category)}` : ""}
            {p.ageRange ? ` · ${p.ageRange} años` : ""}
          </div>
          <h1 className="text-2xl font-extrabold">{p.title}</h1>
          {p.description && <p className="opacity-90 whitespace-pre-line">{p.description}</p>}

          <div className="flex items-center justify-between pt-2">
            <div className="text-xl font-mono">{formatARS(p.priceCents)}</div>
            {owned.has(p.id) ? (
              <div className="flex items-center gap-2">
                <Link href="/mis-compras" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
                  ⬇ Descargar
                </Link>
                <button onClick={addToCart} className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm">
                  Comprar otra vez
                </button>
              </div>
            ) : (
              <button
                onClick={addToCart}
                className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100"
              >
                Agregar
              </button>
            )}
          </div>
          {owned.has(p.id) && (
            <p className="text-sm text-emerald-200">✓ Ya lo compraste. Comprarlo otra vez solo te suma tickets.</p>
          )}

          {ticketPrice && p.priceCents >= ticketPrice * 100 && (
            <div className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 text-amber-200 text-sm font-semibold px-3 py-1">
              🎟 {Math.floor(p.priceCents / (ticketPrice * 100))} de regalo por unidad
            </div>
          )}

        </div>
        </div>
      </div>
    </div>
  );
}

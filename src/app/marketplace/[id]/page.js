"use client";
// Ficha del producto digital: tapa, detalles, vendedor, comprar ahora / agregar al carrito y compartir.

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import useOwnedProducts from "@/hooks/useOwnedProducts";
import ProductCover from "@/components/products/ProductCover";
import CartBar from "@/components/products/CartBar";
import { useCart, addToCart, startCheckout } from "@/lib/cart";
import { typeInfo, categoryLabel } from "@/lib/product-catalog";
import { formatARS } from "@/lib/commerce";

export default function MarketplaceProductDetailPage() {
  const { id } = useParams();
  const { data: session, status } = useSession();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [waiting, setWaiting] = useState(false);

  // Después de "Comprar ahora": preguntar a MP hasta que se acredite (máx. 20 min)
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const t = setInterval(async () => {
      if (Date.now() - started > 20 * 60 * 1000) return clearInterval(t);
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/me/purchases/reconcile", { method: "POST" });
        const j = await res.json().catch(() => ({}));
        if (res.ok && j.approved > 0) {
          clearInterval(t);
          setWaiting(false);
          window.location.reload();
        }
      } catch {}
    }, 5000);
    return () => clearInterval(t);
  }, [waiting]);
  const { ticketPrice } = useRaffleConfig();
  const owned = useOwnedProducts();
  const { lines } = useCart();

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
    return () => {
      abort = true;
    };
  }, [id]);

  const inCart = p && lines.some((x) => x.id === p.id);
  const isOwned = p && owned.has(p.id);
  const isMine = p && session?.user?.id && p.sellerId === session.user.id;
  const tickets = p && ticketPrice ? Math.floor(p.priceCents / (ticketPrice * 100)) : 0;

  function onAdd() {
    const r = addToCart(p);
    setNote(r.ok ? "Agregado al carrito ✓" : r.error);
    setTimeout(() => setNote(""), 2500);
  }

  async function buyNow() {
    if (status !== "authenticated") {
      signIn("google", { callbackUrl: window.location.href });
      return;
    }
    setBusy(true);
    try {
      // Compra directa de este producto (no toca el carrito)
      await startCheckout([{ id: p.id, quantity: 1 }], { email: session?.user?.email });
      setNote("Se abrió Mercado Pago en otra pestaña. Cuando pagues, volvé acá: se acredita solo.");
      setWaiting(true);
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const text = `${p.title} en Riftea${tickets ? ` · trae ${tickets} ticket${tickets > 1 ? "s" : ""} para sorteos` : ""}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: p.title, text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNote("Link copiado ✓");
      setTimeout(() => setNote(""), 2500);
    } catch {}
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
      <div className="max-w-5xl mx-auto px-4 pt-24 pb-32 space-y-6">
        <Link href="/marketplace" className="inline-block text-sm text-white/70 hover:text-white">← Volver al marketplace</Link>

        {loading && <div className="rounded-xl border border-white/10 bg-white/5 p-6">Cargando…</div>}
        {err && <div className="rounded-xl bg-red-500/15 border border-red-400/30 p-4 text-red-100">{err}</div>}

        {p && (
          <div className="grid md:grid-cols-[280px_1fr] gap-8 items-start">
            <ProductCover product={p} className="w-56 md:w-full mx-auto" />

            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-xs text-white/60">
                  {typeInfo(p.type).icon} {typeInfo(p.type).label}
                  {categoryLabel(p.category) ? ` · ${categoryLabel(p.category)}` : ""}
                </div>
                <h1 className="text-3xl font-extrabold leading-tight">{p.title}</h1>
                {p.seller && (
                  <div className="flex items-center gap-2 text-sm text-white/80">
                    {p.seller.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.seller.image} alt="" className="h-6 w-6 rounded-full object-cover" />
                    ) : (
                      <span className="h-6 w-6 rounded-full bg-white/15 flex items-center justify-center text-xs">
                        {p.seller.name?.[0] || "?"}
                      </span>
                    )}
                    <span>
                      Por <b>{p.seller.name}</b>
                    </span>
                    {p.salesCount > 0 && <span className="text-white/50">· {p.salesCount} {p.salesCount === 1 ? "venta" : "ventas"}</span>}
                  </div>
                )}
              </div>

              {/* Precio + acciones */}
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
                <div className="flex items-end justify-between gap-3">
                  <div className="text-3xl font-extrabold font-mono">{formatARS(p.priceCents)}</div>
                  {tickets > 0 && (
                    <div className="rounded-full bg-amber-400/20 text-amber-200 text-sm font-semibold px-3 py-1">
                      🎟 {tickets} {tickets === 1 ? "ticket" : "tickets"} de regalo
                    </div>
                  )}
                </div>

                {isMine ? (
                  <div className="space-y-2">
                    <p className="text-sm text-sky-200">
                      Es tu producto · {p.salesCount || 0} {p.salesCount === 1 ? "venta" : "ventas"}
                    </p>
                    <div className="grid sm:grid-cols-2 gap-2">
                      <Link href={`/ventas/publicar?id=${p.id}`} className="text-center px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 font-bold">
                        ✏️ Editar
                      </Link>
                      <Link href="/ventas" className="text-center px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 font-semibold">
                        Ver mis ventas
                      </Link>
                    </div>
                  </div>
                ) : isOwned ? (
                  <div className="space-y-2">
                    <p className="text-sm text-emerald-200">✓ Ya lo compraste.</p>
                    <div className="grid sm:grid-cols-2 gap-2">
                      <Link href="/mis-compras" className="text-center px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-bold">
                        ⬇ Descargar
                      </Link>
                      <button onClick={onAdd} className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 font-semibold">
                        Comprar otra vez (+🎟)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2">
                    <button
                      onClick={buyNow}
                      disabled={busy}
                      className="px-4 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 font-bold disabled:opacity-60"
                    >
                      {busy ? "Abriendo…" : "Comprar ahora"}
                    </button>
                    <button
                      onClick={onAdd}
                      className={`px-4 py-3 rounded-xl font-semibold ${inCart ? "bg-orange-500/20 text-orange-100" : "bg-white/10 hover:bg-white/20"}`}
                    >
                      {inCart ? "✓ En el carrito (+1)" : "Agregar al carrito"}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <button onClick={share} className="text-sm text-white/80 hover:text-white underline-offset-4 hover:underline">
                    ↗ Compartir
                  </button>
                  {note && <span className="text-sm text-emerald-200">{note}</span>}
                </div>
              </div>

              {/* Detalles */}
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3">
                <h2 className="font-bold">Qué incluye</h2>
                {p.description ? (
                  <p className="text-white/90 whitespace-pre-line leading-relaxed">{p.description}</p>
                ) : (
                  <p className="text-white/50 text-sm">El vendedor no agregó descripción.</p>
                )}
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm pt-2">
                  <dt className="text-white/60">Formato</dt>
                  <dd>{p.fileFormat || typeInfo(p.type).label}</dd>
                  {p.ageRange && (
                    <>
                      <dt className="text-white/60">Edad</dt>
                      <dd>{p.ageRange} años</dd>
                    </>
                  )}
                  <dt className="text-white/60">Entrega</dt>
                  <dd>Descarga inmediata en Mis compras</dd>
                  {p.hasBonus && (
                    <>
                      <dt className="text-white/60">Bonus</dt>
                      <dd>Incluye archivo extra</dd>
                    </>
                  )}
                </dl>
              </div>

              {tickets > 0 && (
                <p className="text-sm text-white/60">
                  Los tickets de regalo te llegan al acreditarse el pago y sirven para cualquier sorteo de Riftea.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <CartBar />
    </div>
  );
}

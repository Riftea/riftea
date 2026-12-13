"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useSearchParams, useRouter } from "next/navigation";
import { formatARS } from "@/lib/commerce";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import ProductCover from "@/components/products/ProductCover";
import useOwnedProducts from "@/hooks/useOwnedProducts";
import CartBar from "@/components/products/CartBar";
import { useCart, clearCart, setQty, addToCart as addToCartLib } from "@/lib/cart";
import { CATEGORIES, typeInfo } from "@/lib/product-catalog";

/**
 * La página raíz envuelve con <Suspense> para poder usar useSearchParams.
 */
export default function MarketplacePage() {
  return (
    <Suspense fallback={<div className="p-6">Cargando marketplace…</div>}>
      <MarketplaceContent />
    </Suspense>
  );
}

function MarketplaceContent() {
  const { data: session, status } = useSession();
  const isAuthed = status === "authenticated";
  const router = useRouter();
  const searchParams = useSearchParams();

  // Querystring
  const qParam = searchParams.get("q") || "";
  const catParam = searchParams.get("category") || "";
  const pageParam = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limitParam = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "12", 10)));

  // UI state
  const [q, setQ] = useState(qParam);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: limitParam,
    total: 0,
    totalPages: 1,
  });

  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const { ticketPrice } = useRaffleConfig();
  const owned = useOwnedProducts();
  const ticketCents = ticketPrice ? ticketPrice * 100 : null;
  const ticketsFor = (cents) => (ticketCents ? Math.floor(cents / ticketCents) : null);
  const [reloadKey, setReloadKey] = useState(0);

  // Carrito compartido (lib/cart): la barra inferior lo muestra en todas las páginas de productos
  const { lines: cart } = useCart();
  const setCart = (v) => {
    if (Array.isArray(v) && v.length === 0) clearCart();
  };

  // Vuelta de Mercado Pago: verificamos el pago con MP y acreditamos los tickets
  const payParam = searchParams.get("pay") || "";
  const paymentIdParam = searchParams.get("payment_id") || searchParams.get("collection_id") || "";
  const [payBanner, setPayBanner] = useState(null); // { type, text }
  useEffect(() => {
    if (!payParam) return;
    if (payParam === "failure") {
      setPayBanner({ type: "error", text: "El pago no se completó. No se te cobró nada." });
      return;
    }
    if (!paymentIdParam || !/^\d+$/.test(paymentIdParam) || paymentIdParam === "null") {
      setPayBanner({ type: "info", text: "Volviste de Mercado Pago sin un pago registrado." });
      return;
    }
    if (status !== "authenticated") return;
    let abort = false;
    setPayBanner({ type: "info", text: "Verificando tu pago con Mercado Pago…" });
    (async () => {
      try {
        const res = await fetch("/api/checkout/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentId: paymentIdParam }),
        });
        const data = await res.json().catch(() => ({}));
        if (abort) return;
        if (!res.ok) throw new Error(data?.error || "No se pudo verificar el pago");
        if (data.status === "approved") {
          setCart([]);
          setPayBanner({
            type: "ok",
            text: `¡Pago aprobado! Recibiste ${data.tickets} ${data.tickets === 1 ? "ticket" : "tickets"} para usar en sorteos.`,
          });
        } else if (data.status === "pending") {
          setPayBanner({ type: "info", text: "Tu pago está pendiente. Cuando se apruebe te llegan los tickets." });
        } else {
          setPayBanner({ type: "error", text: "El pago fue rechazado. No se te cobró nada." });
        }
      } catch (e) {
        if (!abort) setPayBanner({ type: "error", text: e.message });
      }
    })();
    return () => {
      abort = true;
    };
  }, [payParam, paymentIdParam, status]);

  // Si salió a pagar y volvió por su cuenta (sin "Volver al sitio"), preguntamos a MP
  useEffect(() => {
    if (status !== "authenticated" || payParam) return;
    let alive = true;
    const check = async () => {
      try {
        const res = await fetch("/api/me/purchases/reconcile", { method: "POST" });
        const j = await res.json().catch(() => ({}));
        if (alive && res.ok && j.approved > 0) {
          setCart([]);
          setPayBanner({ type: "ok", text: "¡Tu pago se acreditó! Ya podés descargar tu compra y usar tus tickets." });
        }
      } catch {}
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      window.removeEventListener("focus", check);
    };
  }, [status, payParam]);

  async function superDeleteProduct(p) {
    if (!window.confirm(`¿Eliminar "${p.title}" del marketplace?`)) return;
    try {
      const res = await fetch(`/api/products/${p.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "No se pudo eliminar");
      if (data?.archived) alert("Tenía compras: quedó retirado del marketplace y se conserva el historial.");
      setQty(p.id, 0);
      setReloadKey((k) => k + 1);
    } catch (e) {
      alert(e.message);
    }
  }

  // Cargar productos desde /api/products/public (parseo defensivo)
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError("");

        const url = new URL("/api/products/public", window.location.origin);
        if (qParam) url.searchParams.set("q", qParam);
        if (catParam) url.searchParams.set("category", catParam);
        url.searchParams.set("page", String(pageParam));
        url.searchParams.set("limit", String(limitParam));

        const res = await fetch(url, { cache: "no-store" });
        const text = await res.text();
        let data = {};
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error(`Respuesta inválida del servidor al listar productos (${res.status}).`);
        }
        if (!res.ok) throw new Error(data?.error || "No se pudieron cargar productos");

        setItems(Array.isArray(data?.items) ? data.items : []);
        setPagination(
          data?.pagination || {
            page: 1,
            limit: limitParam,
            total: 0,
            totalPages: 1,
            hasNext: false,
            hasPrev: false,
          }
        );
      } catch (e) {
        setError(e?.message || "Error al cargar");
      } finally {
        setLoading(false);
      }
    })();
  }, [qParam, catParam, pageParam, limitParam, reloadKey]);

  // Navegación manteniendo filtros
  function goTo(params) {
    const url = new URL(window.location.href);
    const sp = url.searchParams;
    Object.entries(params).forEach(([k, v]) => {
      if (v == null || v === "") sp.delete(k);
      else sp.set(k, String(v));
    });
    router.push(`${url.pathname}?${sp.toString()}`);
  }

  function addToCart(p) {
    const r = addToCartLib(p);
    if (!r.ok) alert(r.error);
  }

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h1 className="text-3xl font-extrabold">Marketplace de digitales</h1>
          <Link href="/sorteos" className="text-sm px-3 py-2 rounded-lg bg-hover hover:bg-hover">
            ↩ Volver a sorteos
          </Link>
        </div>

        {payBanner && (
          <div
            className={`rounded-xl p-4 font-semibold ${
              payBanner.type === "ok"
                ? "bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 border border-emerald-400/40"
                : payBanner.type === "error"
                ? "bg-red-500/20 text-red-900 dark:text-red-100 border border-red-400/40"
                : "bg-hover text-fg border border-line"
            }`}
          >
            {payBanner.text}
            {payBanner.type === "ok" && (
              <>
                <Link href="/mis-compras" className="ml-3 underline font-normal">Descargar mi compra</Link>
                <Link href="/mis-tickets" className="ml-3 underline font-normal">Ver mis tickets</Link>
              </>
            )}
          </div>
        )}

        {/* Búsqueda */}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            goTo({ q, page: 1 });
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar (título o descripción)…"
            className="flex-1 rounded-xl bg-hover px-3 py-2 outline-none focus:bg-hover ring-1 ring-line"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-hover hover:bg-hover font-semibold">
            Buscar
          </button>
        </form>

        {/* Categorías */}
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {[{ value: "", label: "Todo" }, ...CATEGORIES].map((c) => (
            <button
              key={c.value || "all"}
              onClick={() => goTo({ category: c.value, page: 1 })}
              className={`shrink-0 px-3 py-1.5 rounded-full text-sm font-semibold transition ${
                catParam === c.value ? "bg-orange-500 text-white shadow-sm" : "bg-card ring-1 ring-line text-muted hover:text-fg"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Grid de productos */}
        <section className="space-y-3">
          {loading ? (
            <p className="opacity-80">Cargando productos…</p>
          ) : error ? (
            <p className="text-red-700 dark:text-red-300">{error}</p>
          ) : items.length === 0 ? (
            <p>No hay productos para mostrar.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-6">
              {items.map((p) => (
                <div key={p.id} className="group flex flex-col">
                  <Link href={`/marketplace/${p.id}`} className="relative block transition-transform duration-200 group-hover:-translate-y-1">
                    <ProductCover product={p} />
                    {owned.has(p.id) && (
                      <span className="absolute top-2 left-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                        ✓ Ya lo tenés
                      </span>
                    )}
                  </Link>
                  <Link href={`/marketplace/${p.id}`} className="mt-2">
                    <h3 className="text-sm font-bold leading-snug line-clamp-2 group-hover:underline">{p.title}</h3>
                  </Link>
                  <div className="text-[11px] opacity-60">{typeInfo(p.type).label}</div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-sm">{formatARS(p.priceCents)}</span>
                    {ticketsFor(p.priceCents) > 0 && (
                      <span className="rounded-full bg-amber-400/20 text-amber-800 dark:text-amber-200 text-[10px] font-semibold px-2 py-0.5">
                        🎟 {ticketsFor(p.priceCents)}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    {session?.user?.id && p.sellerId === session.user.id ? (
                      <Link
                        href={`/ventas/publicar?id=${p.id}`}
                        className="flex-1 text-center px-3 py-1.5 rounded-lg bg-sky-600/80 hover:bg-sky-600 text-white text-sm font-semibold"
                      >
                        ✏️ Editar
                      </Link>
                    ) : owned.has(p.id) ? (
                      <>
                        <Link
                          href="/mis-compras"
                          className="flex-1 text-center px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                        >
                          ⬇ Descargar
                        </Link>
                        <button
                          onClick={() => addToCart(p)}
                          title="Comprar otra vez (más tickets)"
                          className="px-2 py-1.5 rounded-lg bg-hover hover:bg-hover text-fg text-xs"
                        >
                          + 🎟
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => addToCart(p)}
                        className={`flex-1 px-3 py-1.5 rounded-lg text-sm font-semibold ${
                          cart.some((c) => c.id === p.id)
                            ? "bg-orange-500/25 text-orange-900 dark:text-orange-100"
                            : "bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-900 dark:text-emerald-100"
                        }`}
                      >
                        {cart.some((c) => c.id === p.id) ? "✓ En el carrito (+1)" : "Agregar al carrito"}
                      </button>
                    )}
                    {isSuper && (
                      <button
                        onClick={() => superDeleteProduct(p)}
                        title="Eliminar (solo superadmin)"
                        className="px-2 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-900 dark:text-red-100 text-sm"
                      >
                        🗑
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Paginación */}
          {pagination?.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                disabled={pagination.page <= 1}
                onClick={() => goTo({ page: pagination.page - 1 })}
                className="px-3 py-1.5 rounded-lg bg-hover hover:bg-hover disabled:opacity-40"
              >
                ← Anterior
              </button>
              <span className="text-sm opacity-80">
                Página {pagination.page} de {pagination.totalPages}
              </span>
              <button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => goTo({ page: pagination.page + 1 })}
                className="px-3 py-1.5 rounded-lg bg-hover hover:bg-hover disabled:opacity-40"
              >
                Siguiente →
              </button>
            </div>
          )}
        </section>

        <p className="text-sm opacity-80">
          Cada compra regala tickets para usar en cualquier sorteo: 1 ticket cada {ticketPrice ? formatARS(ticketPrice * 100) : "…"}.
        </p>
        {cart.length > 0 && <div className="h-24" aria-hidden />}
      </div>

      <CartBar />
    </div>
  );
}

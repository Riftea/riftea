"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useSearchParams, useRouter } from "next/navigation";
import { formatARS } from "@/lib/commerce";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import ProductCover from "@/components/products/ProductCover";
import useOwnedProducts from "@/hooks/useOwnedProducts";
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

  // Carrito (se guarda en el navegador para que "Agregar" desde el detalle también sume)
  const [cart, setCart] = useState([]); // { id, title, unitPrice(cents), quantity }
  const [cartReady, setCartReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("cart") || "[]");
      if (Array.isArray(saved)) setCart(saved.slice(0, 1));
    } catch {}
    setCartReady(true);
  }, []);
  useEffect(() => {
    if (!cartReady) return;
    try {
      localStorage.setItem("cart", JSON.stringify(cart));
    } catch {}
  }, [cart, cartReady]);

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
      setCart((prev) => prev.filter((x) => x.id !== p.id));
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

  // Carrito helpers
  // Por ahora el pago acepta un solo producto por compra (con la cantidad que quieras).
  function addToCart(p) {
    setCart((prev) => {
      const same = prev.find((x) => x.id === p.id);
      if (same) return [{ ...same, quantity: Math.min(50, same.quantity + 1) }];
      if (prev.length > 0 && !window.confirm("Por ahora se compra un producto por vez. ¿Reemplazar el del carrito?")) {
        return prev;
      }
      return [{ id: p.id, title: p.title, unitPrice: p.priceCents, quantity: 1 }];
    });
  }
  function updateQty(id, q) {
    const n = Math.min(50, Math.max(1, Number.isFinite(q) ? q : 1));
    setCart((prev) => prev.map((x) => (x.id === id ? { ...x, quantity: n } : x)));
  }
  function removeFromCart(id) {
    setCart((prev) => prev.filter((x) => x.id !== id));
  }

  const totalCents = useMemo(
    () => cart.reduce((acc, it) => acc + it.unitPrice * it.quantity, 0),
    [cart]
  );
  const ticketsPreview = ticketsFor(totalCents) ?? 0;

  // Checkout: redirige al flujo de MP Wallet / Checkout Pro
  async function checkout() {
    try {
      if (!isAuthed) {
        alert("Iniciá sesión para comprar");
        return;
      }
      if (cart.length === 0) {
        alert("Tu carrito está vacío.");
        return;
      }

      // Por compatibilidad con el backend actual: un solo ítem
      const first = cart[0];

      // 🚨 OJO: la ruta correcta es /api/checkout/preference (con “ck”)
      const res = await fetch("/api/checkout/preference", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: first.id,
          quantity: first.quantity,
          buyer: { email: session?.user?.email || undefined },
        }),
      });

      // Parse defensivo
      const text = await res.text();
      let data = {};
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Respuesta inválida del servidor al iniciar pago (${res.status}).`);
      }
      if (!res.ok) throw new Error(data?.error || "No se pudo iniciar el pago");

      if (data.init_point) {
        window.location.href = data.init_point;
        return;
      }
      if (data.preferenceId) {
        window.location.href =
          `https://www.mercadopago.com/checkout/v1/redirect?pref_id=` +
          encodeURIComponent(data.preferenceId);
        return;
      }
      throw new Error("El servidor no devolvió datos de redirección de pago.");
    } catch (e) {
      console.error(e);
      alert(e?.message || "Error en el checkout");
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 text-white">
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h1 className="text-3xl font-extrabold">Marketplace de digitales</h1>
          <Link href="/sorteos" className="text-sm px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20">
            ↩ Volver a sorteos
          </Link>
        </div>

        {payBanner && (
          <div
            className={`rounded-xl p-4 font-semibold ${
              payBanner.type === "ok"
                ? "bg-emerald-500/20 text-emerald-100 border border-emerald-400/40"
                : payBanner.type === "error"
                ? "bg-red-500/20 text-red-100 border border-red-400/40"
                : "bg-white/10 text-white border border-white/20"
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
            className="flex-1 rounded-xl bg-white/10 px-3 py-2 outline-none focus:bg-white/15"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-semibold">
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
                catParam === c.value ? "bg-white text-slate-900" : "bg-white/10 hover:bg-white/20"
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
            <p className="text-red-300">{error}</p>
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
                      <span className="rounded-full bg-amber-400/20 text-amber-200 text-[10px] font-semibold px-2 py-0.5">
                        🎟 {ticketsFor(p.priceCents)}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    {owned.has(p.id) ? (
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
                          className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs"
                        >
                          + 🎟
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => addToCart(p)}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 text-sm font-semibold"
                      >
                        Agregar
                      </button>
                    )}
                    {isSuper && (
                      <button
                        onClick={() => superDeleteProduct(p)}
                        title="Eliminar (solo superadmin)"
                        className="px-2 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 text-sm"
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
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
              >
                ← Anterior
              </button>
              <span className="text-sm opacity-80">
                Página {pagination.page} de {pagination.totalPages}
              </span>
              <button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => goTo({ page: pagination.page + 1 })}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
              >
                Siguiente →
              </button>
            </div>
          )}
        </section>

        {/* Carrito */}
        <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <h2 className="text-xl font-bold mb-3">Carrito</h2>
          {cart.length === 0 ? (
            <p className="opacity-80">Tu carrito está vacío.</p>
          ) : (
            <div className="space-y-3">
              {cart.map((it) => (
                <div key={it.id} className="flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="font-semibold">{it.title}</div>
                    <div className="text-sm opacity-80">{formatARS(it.unitPrice)} c/u</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-lg bg-white/10 overflow-hidden">
                      <button
                        onClick={() =>
                          it.quantity <= 1 ? removeFromCart(it.id) : updateQty(it.id, it.quantity - 1)
                        }
                        aria-label={it.quantity <= 1 ? "Quitar del carrito" : "Restar uno"}
                        className="w-9 h-9 text-lg font-bold hover:bg-white/20"
                      >
                        {it.quantity <= 1 ? "🗑" : "−"}
                      </button>
                      <span className="w-10 text-center font-semibold tabular-nums">{it.quantity}</span>
                      <button
                        onClick={() => updateQty(it.id, it.quantity + 1)}
                        disabled={it.quantity >= 50}
                        aria-label="Sumar uno"
                        className="w-9 h-9 text-lg font-bold hover:bg-white/20 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="w-28 text-right font-mono">{formatARS(it.unitPrice * it.quantity)}</div>
                </div>
              ))}
              <hr className="border-white/10" />
              <div className="flex items-center justify-between">
                <div className="text-sm opacity-90">
                  Con esta compra vas a recibir <b>{ticketsPreview}</b>{" "}
                  {ticketsPreview === 1 ? "ticket" : "tickets"} para usar en sorteos.
                </div>
                <div className="text-lg font-extrabold">Total: {formatARS(totalCents)}</div>
              </div>
              <div className="flex items-center justify-end gap-3">
                <button
                  onClick={checkout}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 font-bold"
                >
                  Comprar ahora
                </button>
              </div>
            </div>
          )}
        </section>

        <p className="text-sm opacity-80">
          Cada compra regala tickets para usar en cualquier sorteo: 1 ticket cada {ticketPrice ? formatARS(ticketPrice * 100) : "…"}.
        </p>
      </div>
    </div>
  );
}

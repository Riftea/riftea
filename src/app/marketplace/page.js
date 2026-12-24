"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import { useSession } from "next-auth/react";
import { useHiddenView } from "@/lib/hidden-view";
import { useSearchParams, useRouter } from "next/navigation";
import { formatARS } from "@/lib/commerce";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import ProductCover from "@/components/products/ProductCover";
import useOwnedProducts from "@/hooks/useOwnedProducts";
import CartBar from "@/components/products/CartBar";
import { useCart, clearCart, setQty, addToCart as addToCartLib } from "@/lib/cart";
import { PRODUCT_TYPES, typeInfo, kindLabel, categoriesFor, categoryLabel } from "@/lib/product-catalog";
import Icon from "@/components/ui/icons";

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
  const { showHidden } = useHiddenView();
  const isAuthed = status === "authenticated";
  const router = useRouter();
  const searchParams = useSearchParams();

  // Querystring
  const qParam = searchParams.get("q") || "";
  const catParam = searchParams.get("category") || "";
  const typeParam = (searchParams.get("type") || "").toUpperCase();
  const sortParam = searchParams.get("sort") || "";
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
  const { boughtTicketPrice: ticketPrice } = useRaffleConfig(); // 1 ticket = 5 chances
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

  const [confirmDel, setConfirmDel] = useState(null); // id del producto a eliminar (superadmin)
  const [toast, setToast] = useState(null);
  const notify = (text, ok = false) => {
    setToast({ text, ok });
    clearTimeout(notify._t);
    notify._t = setTimeout(() => setToast(null), 3500);
  };

  async function superDeleteProduct(p) {
    setConfirmDel(null);
    try {
      const res = await fetch(`/api/products/${p.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "No se pudo eliminar");
      notify(data?.archived ? "Tenía compras: quedó retirado del marketplace y se conserva el historial." : "Producto eliminado.", true);
      setQty(p.id, 0);
      setReloadKey((k) => k + 1);
    } catch (e) {
      notify(e.message);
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
        if (typeParam) url.searchParams.set("type", typeParam);
        if (sortParam) url.searchParams.set("sort", sortParam);
        url.searchParams.set("page", String(pageParam));
        url.searchParams.set("limit", String(limitParam));
        if (showHidden) url.searchParams.set("ocultos", "1");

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
          data?.pagination || { page: 1, limit: limitParam, total: 0, totalPages: 1, hasNext: false, hasPrev: false }
        );
      } catch (e) {
        setError(e?.message || "Error al cargar");
      } finally {
        setLoading(false);
      }
    })();
  }, [qParam, catParam, typeParam, sortParam, pageParam, limitParam, reloadKey, showHidden]);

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
    if (!r.ok) notify(r.error);
  }

  const catLabel = categoryLabel(catParam);
  const sortLabel = SORTS.find((x) => x.value === sortParam)?.label || SORTS[0].label;
  // El tipo se ve en la fila de chips y la categoría en su menú: acá solo la búsqueda
  const activeFilters = [qParam && { key: "q", label: `“${qParam}”` }].filter(Boolean);
  // Tipos en chips (los más vendidos primero)
  const TYPE_CHIPS = [{ value: "", label: "Todo", icon: "✨" }, ...["GAME", "KIDS_BOOK", "EBOOK", "PDF_COURSE", "PHOTO", "VIDEO_COURSE", "TEMPLATE", "AUDIO", "FILE"]
    .map((v) => PRODUCT_TYPES.find((t) => t.value === v))
    .filter(Boolean)
    .map((t) => ({ value: t.value, label: t.value === "GAME" ? "Juegos" : t.short, icon: t.icon }))];

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-10">
        {/* Encabezado */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 sm:gap-5">
          <div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">Contenido digital</h1>
            <p className="mt-1.5 hidden sm:block text-muted max-w-xl">
              Cursos, libros, juegos, actividades y más. Lo comprás una vez y es tuyo para siempre.
            </p>
          </div>

          {/* Buscador */}
          <form
            className="w-full lg:w-[420px] flex items-center gap-2 rounded-2xl bg-card ring-1 ring-line px-3 py-2 shadow-sm focus-within:ring-2 focus-within:ring-orange-500/40"
            onSubmit={(e) => {
              e.preventDefault();
              goTo({ q, page: 1 });
            }}
          >
            <Icon name="search" className="w-5 h-5 text-subtle shrink-0" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar cursos, libros, plantillas…"
              className="flex-1 min-w-0 bg-transparent py-1.5 outline-none placeholder:text-subtle"
              aria-label="Buscar"
            />
            <button type="submit" className="shrink-0 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-1.5 text-sm font-semibold text-white">
              Buscar
            </button>
          </form>
        </div>

        {/* Aviso de pago */}
        {payBanner && (
          <div
            className={`mt-6 rounded-xl px-4 py-3 text-sm font-semibold border ${
              payBanner.type === "ok"
                ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border-emerald-500/30"
                : payBanner.type === "error"
                ? "bg-red-500/10 text-red-800 dark:text-red-200 border-red-500/30"
                : "bg-card text-fg border-line"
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

        {/* Tipos: chips que se deslizan */}
        <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:mt-7 sm:flex-wrap sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TYPE_CHIPS.map((t) => {
            const on = (typeParam || "") === t.value;
            return (
              <button
                key={t.value || "all"}
                onClick={() => goTo({ type: t.value, category: "", page: 1 })}
                className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${
                  on ? "bg-fg text-app ring-fg" : "bg-card text-fg ring-line hover:bg-hover"
                }`}
              >
                <span className="mr-1">{t.icon}</span>
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Categoría + orden + cantidad, en una sola fila */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Dropdown
            icon="list"
            label={catLabel || (typeParam === "GAME" ? "Tipo de juego" : typeParam === "PHOTO" ? "Tipo de imágenes" : "Categoría")}
            active={!!catParam}
            wide
            options={[{ value: "", label: "Todas las categorías", icon: "✨" }, ...categoriesFor(typeParam).map((c) => ({ ...c, icon: CAT_ICONS[c.value] || "•" }))]}
            value={catParam}
            onPick={(v) => goTo({ category: v, page: 1 })}
          />
          <Dropdown
            icon="swap"
            label={sortLabel}
            active={!!sortParam}
            align="right"
            options={SORTS}
            value={sortParam}
            onPick={(v) => goTo({ sort: v, page: 1 })}
          />

          {activeFilters.map((f) => (
            <button
              key={f.key}
              onClick={() => {
                if (f.key === "q") setQ("");
                goTo({ [f.key]: "", page: 1 });
              }}
              className="inline-flex items-center gap-1 rounded-full bg-orange-500/10 px-3 py-1.5 text-sm font-medium text-orange-700 dark:text-orange-300 hover:bg-orange-500/20"
              title="Quitar filtro"
            >
              {f.label} <Icon name="close" className="w-3.5 h-3.5" />
            </button>
          ))}
          {activeFilters.length > 1 && (
            <button
              onClick={() => {
                setQ("");
                goTo({ category: "", type: "", q: "", sort: "", page: 1 });
              }}
              className="text-sm text-muted hover:text-fg underline-offset-2 hover:underline"
            >
              Limpiar todo
            </button>
          )}

          {isSuper && (
            <Link href="/admin/orden-marketplace" title="Ordenar el marketplace" className="ml-auto grid h-9 w-9 place-items-center rounded-full border border-line bg-card text-sm hover:bg-hover">
              📌
            </Link>
          )}
          {!loading && !error && (
            <span className={`${isSuper ? "" : "ml-auto "}text-sm text-subtle`}>
              {pagination?.total ?? items.length} {(pagination?.total ?? items.length) === 1 ? "producto" : "productos"}
            </span>
          )}
        </div>

        {/* Grid de productos */}
        <section className="mt-6">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="rounded-2xl bg-card ring-1 ring-line p-3 animate-pulse">
                  <div className="aspect-[2/3] rounded-xl bg-hover" />
                  <div className="mt-3 h-4 w-4/5 rounded bg-hover" />
                  <div className="mt-2 h-4 w-1/3 rounded bg-hover" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-red-700 dark:text-red-300">{error}</div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl bg-card ring-1 ring-line px-6 py-14 text-center">
              <span className="mx-auto mb-4 flex w-14 h-14 rounded-2xl bg-hover items-center justify-center text-subtle">
                <Icon name="search" className="w-7 h-7" />
              </span>
              <p className="font-semibold">No encontramos productos{activeFilters.length ? " con esos filtros" : ""}</p>
              {activeFilters.length > 0 && (
                <button
                  onClick={() => {
                    setQ("");
                    goTo({ category: "", type: "", q: "", sort: "", page: 1 });
                  }}
                  className="mt-3 text-sm font-medium text-orange-600 dark:text-orange-400 hover:underline"
                >
                  Ver todo el catálogo
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
              {items.map((p) => {
                const inCart = cart.some((c) => c.id === p.id);
                const mine = session?.user?.id && p.sellerId === session.user.id;
                const tk = ticketsFor(p.priceCents);
                return (
                  <article
                    key={p.id}
                    className="group flex flex-col rounded-2xl bg-card ring-1 ring-line p-3 transition-all duration-200 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/5 dark:hover:shadow-black/40 hover:ring-fg/15"
                  >
                    <Link href={`/marketplace/${p.id}`} className="relative block">
                      <ProductCover product={p} />
                      {p.isActive === false ? (
                        <span className="absolute bottom-2 left-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                          ⛔ Bloqueado
                        </span>
                      ) : p.isPrivate ? (
                        <span className="absolute bottom-2 left-2 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                          🔗 Oculto
                        </span>
                      ) : null}
                      {owned.has(p.id) && (
                        <span className="absolute top-2 left-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                          ✓ Ya lo tenés
                        </span>
                      )}
                    </Link>

                    <Link href={`/marketplace/${p.id}`} className="mt-3 flex-1">
                      <div className="text-[11px] font-medium uppercase tracking-wide text-subtle">{kindLabel(p)}</div>
                      {isSuper && p.createdAt && (
                        <div className="text-[10px] text-subtle" title={p.updatedAt ? `Actualizado: ${new Date(p.updatedAt).toLocaleString("es-AR")}` : undefined}>
                          🗓 {new Date(p.createdAt).toLocaleDateString("es-AR")}
                          {p.updatedAt && new Date(p.updatedAt) - new Date(p.createdAt) > 60000 ? ` · act. ${new Date(p.updatedAt).toLocaleDateString("es-AR")}` : ""}
                        </div>
                      )}
                      <h3 className="mt-0.5 text-[15px] font-semibold leading-snug line-clamp-2 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                        {p.title}
                      </h3>
                    </Link>
                    {p.seller && (
                      <Link href={`/tienda/${p.seller.id}`} className="mt-1 text-xs text-muted hover:text-orange-600 dark:hover:text-orange-400 truncate">
                        por {p.seller.name}
                        {p.seller.verified && <VerifiedBadge compact className="ml-1 h-3.5 w-3.5 text-[8px]" />}
                      </Link>
                    )}

                    {p.rating?.avg != null && (
                      <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-300">
                        ★ {p.rating.avg.toFixed(1)} <span className="font-normal text-muted">({p.rating.count})</span>
                      </div>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-lg font-bold tabular-nums">{formatARS(p.priceCents)}</span>

                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      {mine ? (
                        <Link
                          href={`/ventas/publicar?id=${p.id}`}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-hover hover:bg-black/10 dark:hover:bg-white/10 px-3 py-2 text-sm font-semibold"
                        >
                          <Icon name="edit" className="w-4 h-4" /> Editar
                        </Link>
                      ) : owned.has(p.id) ? (
                        <>
                          <Link
                            href="/mis-compras"
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
                          >
                            <Icon name="download" className="w-4 h-4" /> Descargar
                          </Link>
                        </>
                      ) : (
                        <button
                          onClick={() => addToCart(p)}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
                            inCart
                              ? "bg-orange-500/15 text-orange-700 dark:text-orange-300 hover:bg-orange-500/25"
                              : "bg-orange-500 hover:bg-orange-600 text-white shadow-sm shadow-orange-500/20"
                          }`}
                        >
                          <Icon name={inCart ? "check" : "cart"} className="w-4 h-4" />
                          {inCart ? "En el carrito" : "Agregar"}
                        </button>
                      )}
                      {isSuper &&
                        (confirmDel === p.id ? (
                          <span className="flex items-center gap-1">
                            <button onClick={() => superDeleteProduct(p)} className="rounded-lg bg-red-600 px-2 py-1.5 text-xs font-bold text-white">
                              Sí
                            </button>
                            <button onClick={() => setConfirmDel(null)} className="rounded-lg border border-line px-2 py-1.5 text-xs">
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            onClick={() => setConfirmDel(p.id)}
                            title="Eliminar (solo superadmin)"
                            aria-label="Eliminar producto"
                            className="rounded-xl px-2.5 py-2 text-subtle hover:text-red-500 hover:bg-red-500/10"
                          >
                            <Icon name="trash" className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Paginación */}
          {pagination?.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-2">
              <button
                disabled={pagination.page <= 1}
                onClick={() => goTo({ page: pagination.page - 1 })}
                className="inline-flex items-center gap-1 rounded-xl bg-card ring-1 ring-line px-3 py-2 text-sm hover:bg-hover disabled:opacity-40"
              >
                <Icon name="chevronRight" className="w-4 h-4 rotate-180" /> Anterior
              </button>
              <span className="px-2 text-sm text-muted whitespace-nowrap">
                {pagination.page} de {pagination.totalPages}
              </span>
              <button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => goTo({ page: pagination.page + 1 })}
                className="inline-flex items-center gap-1 rounded-xl bg-card ring-1 ring-line px-3 py-2 text-sm hover:bg-hover disabled:opacity-40"
              >
                Siguiente <Icon name="chevronRight" className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>

        {cart.length > 0 && <div className="h-24" aria-hidden />}
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg shadow-xl text-sm font-medium text-white ${
            toast.ok ? "bg-emerald-600" : "bg-red-600"
          }`}
        >
          {toast.text}
        </div>
      )}

      <CartBar />
    </div>
  );
}

/* ====================== Menú desplegable de filtros ====================== */

const SORTS = [
  { value: "", label: "Destacados", icon: "⭐" },
  { value: "nuevos", label: "Más nuevos", icon: "🆕" },
  { value: "precio_asc", label: "Menor precio", icon: "⬇️" },
  { value: "precio_desc", label: "Mayor precio", icon: "⬆️" },
];

const CAT_ICONS = {
  infantil: "🧸",
  educacion: "🎓",
  negocios: "💼",
  cocina: "🍳",
  salud: "🌿",
  arte: "🎨",
  tecnologia: "💻",
  hogar: "🛠️",
  entretenimiento: "🎮",
  otros: "📦",
};

function Dropdown({ icon, label, options, value, onPick, active = false, wide = false, align = "left" }) {
  const [open, setOpen] = useState(false);
  const [fixedTop, setFixedTop] = useState(null); // en celu el menú se ubica a lo ancho de la pantalla
  const ref = useRef(null);

  const toggle = () => {
    if (!open && typeof window !== "undefined" && window.innerWidth < 640 && ref.current) {
      setFixedTop(ref.current.getBoundingClientRect().bottom + 8);
    } else {
      setFixedTop(null);
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium ring-1 transition-colors ${
          active ? "bg-orange-500/10 ring-orange-500/40 text-orange-700 dark:text-orange-300" : "bg-card ring-line text-fg hover:bg-hover"
        }`}
      >
        <Icon name={icon} className="w-4 h-4" />
        <span className="max-w-[11rem] truncate">{label}</span>
        <Icon name="chevronDown" className={`w-4 h-4 text-subtle transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          style={fixedTop != null ? { position: "fixed", top: fixedTop, left: 12, right: 12, maxHeight: `calc(100vh - ${fixedTop + 16}px)` } : undefined}
          className={`z-40 rounded-xl bg-elev ring-1 ring-line shadow-2xl shadow-black/10 dark:shadow-black/50 p-1.5 overflow-y-auto ${
            fixedTop != null ? "" : `absolute mt-2 ${align === "right" ? "right-0" : "left-0"}`
          } ${wide ? `${fixedTop != null ? "" : "w-[30rem]"} grid grid-cols-1 sm:grid-cols-2 gap-0.5` : fixedTop != null ? "" : "w-60"}`}
          role="listbox"
        >
          {options.map((o) => {
            const sel = (o.value || "") === (value || "");
            return (
              <button
                key={o.value || "all"}
                type="button"
                role="option"
                aria-selected={sel}
                onClick={() => {
                  setOpen(false);
                  onPick(o.value);
                }}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  sel ? "bg-orange-500/10 text-orange-700 dark:text-orange-300 font-semibold" : "hover:bg-hover"
                }`}
              >
                <span className="w-5 text-center">{o.icon}</span>
                <span className="flex-1">{o.label}</span>
                {sel && <Icon name="check" className="w-4 h-4" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

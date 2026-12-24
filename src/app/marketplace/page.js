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
  const [showFilters, setShowFilters] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuFor, setMenuFor] = useState(null);
  // Cerrar menús al tocar afuera
  useEffect(() => {
    if (!menuFor && !moreOpen) return;
    const close = (e) => {
      if (e.target.closest?.("[data-menu]")) return;
      setMenuFor(null);
      setMoreOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuFor, moreOpen]);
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
  // Pestañas de tipo: Libros junta ebooks, libros infantiles y cursos en PDF
  const TABS = [
    { value: "", label: "Todo" },
    { value: "GAME", label: "Juegos" },
    { value: "EBOOK,KIDS_BOOK,PDF_COURSE", label: "Libros" },
  ];
  const MORE = ["PHOTO", "VIDEO_COURSE", "TEMPLATE", "AUDIO", "FILE"]
    .map((v) => PRODUCT_TYPES.find((t) => t.value === v))
    .filter(Boolean)
    .map((t) => ({ value: t.value, label: t.short, icon: t.icon }));
  const moreActive = MORE.some((m) => m.value === typeParam);

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-10">
        {/* Encabezado: título + cantidad */}
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Marketplace</h1>
          {!loading && !error && (
            <span className="pb-1 text-sm text-muted">
              {pagination?.total ?? items.length} {(pagination?.total ?? items.length) === 1 ? "producto" : "productos"}
            </span>
          )}
        </div>

        {/* Buscador + botón de filtros */}
        <div className="mt-4 flex items-center gap-2">
          <form
            className="flex flex-1 items-center gap-2 rounded-2xl bg-card ring-1 ring-line px-4 py-3 focus-within:ring-2 focus-within:ring-orange-500/40"
            onSubmit={(e) => {
              e.preventDefault();
              goTo({ q, page: 1 });
            }}
          >
            <Icon name="search" className="w-5 h-5 text-subtle shrink-0" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar contenido"
              enterKeyHint="search"
              className="flex-1 min-w-0 bg-transparent outline-none placeholder:text-subtle"
              aria-label="Buscar"
            />
          </form>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-label="Filtros"
            aria-expanded={showFilters}
            className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl ring-1 transition ${showFilters ? "bg-fg text-app ring-fg" : "bg-card text-fg ring-line hover:bg-hover"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="10" cy="17" r="2" />
            </svg>
            {(catParam || sortParam) && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-orange-500" />}
          </button>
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

        {/* Pestañas: Todo · Juegos · Libros · Más */}
        <div className="mt-4 flex items-center gap-6 border-b border-line">
          {TABS.map((t) => {
            const on = (typeParam || "") === t.value;
            return (
              <button
                key={t.value || "all"}
                onClick={() => goTo({ type: t.value, category: "", page: 1 })}
                className={`-mb-px border-b-2 pb-2.5 text-[17px] font-semibold transition ${on ? "border-orange-500 text-orange-600 dark:text-orange-400" : "border-transparent text-fg/80 hover:text-fg"}`}
              >
                {t.label}
              </button>
            );
          })}
          <div className="relative -mb-px" data-menu>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className={`flex items-center gap-1 border-b-2 pb-2.5 text-[17px] font-semibold transition ${moreActive ? "border-orange-500 text-orange-600 dark:text-orange-400" : "border-transparent text-fg/80 hover:text-fg"}`}
            >
              {moreActive ? MORE.find((m) => m.value === typeParam)?.label : "Más"}
              <Icon name="chevronDown" className={`w-4 h-4 transition ${moreOpen ? "rotate-180" : ""}`} />
            </button>
            {moreOpen && (
              <div className="absolute left-0 z-30 mt-2 w-48 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-line" onClick={() => setMoreOpen(false)}>
                {MORE.map((m) => (
                  <button key={m.value} onClick={() => goTo({ type: m.value, category: "", page: 1 })} className={`flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm hover:bg-hover ${typeParam === m.value ? "font-bold text-orange-600 dark:text-orange-400" : "text-fg"}`}>
                    <span>{m.icon}</span> {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Filtros (se abren con el botón) */}
        {showFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-card p-3 ring-1 ring-line">
            <Dropdown
              icon="list"
              label={catLabel || (typeParam === "GAME" ? "Tipo de juego" : typeParam === "PHOTO" ? "Tipo de imágenes" : "Categoría")}
              active={!!catParam}
              wide
              options={[{ value: "", label: "Todas las categorías", icon: "✨" }, ...categoriesFor(typeParam.includes(",") ? "" : typeParam).map((c) => ({ ...c, icon: CAT_ICONS[c.value] || "•" }))]}
              value={catParam}
              onPick={(v) => goTo({ category: v, page: 1 })}
            />
            <Dropdown icon="swap" label={sortLabel} active={!!sortParam} align="right" options={SORTS} value={sortParam} onPick={(v) => goTo({ sort: v, page: 1 })} />
            {(catParam || sortParam || qParam) && (
              <button
                onClick={() => {
                  setQ("");
                  goTo({ category: "", q: "", sort: "", page: 1 });
                }}
                className="text-sm text-muted hover:text-fg hover:underline"
              >
                Limpiar
              </button>
            )}
            {isSuper && (
              <Link href="/admin/orden-marketplace" className="ml-auto rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:bg-hover">
                📌 Ordenar
              </Link>
            )}
          </div>
        )}

        {qParam && (
          <div className="mt-3 flex items-center gap-2 text-sm text-muted">
            Resultados para <b className="text-fg">“{qParam}”</b>
            <button
              onClick={() => {
                setQ("");
                goTo({ q: "", page: 1 });
              }}
              className="text-orange-600 hover:underline dark:text-orange-400"
            >
              Quitar
            </button>
          </div>
        )}

        {/* Grid de productos */}
        <section className="mt-6">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="animate-pulse">
                  <div className="aspect-[2/3] rounded-2xl bg-hover" />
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
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-7 sm:gap-x-6">
              {items.map((p) => {
                const inCart = cart.some((c) => c.id === p.id);
                const mine = session?.user?.id && p.sellerId === session.user.id;
                const tk = ticketsFor(p.priceCents);
                return (
                  <article key={p.id} className="group relative flex flex-col">
                    <Link href={`/marketplace/${p.id}`} className="relative block transition duration-200 group-hover:-translate-y-1">
                      <ProductCover product={p} showBadge={false} showAge={false} className="!rounded-2xl" />
                      {p.isActive === false ? (
                        <span className="absolute bottom-2 left-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">⛔ Bloqueado</span>
                      ) : p.isPrivate ? (
                        <span className="absolute bottom-2 left-2 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white shadow">🔗 Oculto</span>
                      ) : null}
                      {owned.has(p.id) && (
                        <span className="absolute top-2 left-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">✓ Ya lo tenés</span>
                      )}
                    </Link>

                    <div className="mt-2.5 flex items-start gap-1">
                      <Link href={`/marketplace/${p.id}`} className="min-w-0 flex-1">
                        <h3 className="truncate text-[17px] font-semibold leading-snug group-hover:text-orange-600 dark:group-hover:text-orange-400">{p.title}</h3>
                        <div className="text-xl font-extrabold tabular-nums">{formatARS(p.priceCents)}</div>
                      </Link>
                      <button
                        type="button"
                        data-menu
                        onClick={() => setMenuFor((v) => (v === p.id ? null : p.id))}
                        aria-label="Más opciones"
                        className="-mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-xl leading-none text-muted hover:bg-hover hover:text-fg"
                      >
                        ⋮
                      </button>
                    </div>

                    {menuFor === p.id && (
                      <div data-menu className="absolute right-0 top-full z-30 -mt-2 w-56 overflow-hidden rounded-xl bg-card py-1 text-sm shadow-xl ring-1 ring-line">
                        {mine ? (
                          <Link href={`/ventas/publicar?id=${p.id}`} className="flex items-center gap-2 px-4 py-2.5 hover:bg-hover">
                            <Icon name="edit" className="w-4 h-4" /> Editar
                          </Link>
                        ) : owned.has(p.id) ? (
                          <Link href="/mis-compras" className="flex items-center gap-2 px-4 py-2.5 hover:bg-hover">
                            <Icon name="download" className="w-4 h-4" /> Descargar
                          </Link>
                        ) : (
                          <button
                            onClick={() => {
                              addToCart(p);
                              setMenuFor(null);
                            }}
                            className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-hover"
                          >
                            <Icon name={inCart ? "check" : "cart"} className="w-4 h-4" /> {inCart ? "Ya está en el carrito" : "Agregar al carrito"}
                          </button>
                        )}
                        {p.seller && (
                          <Link href={`/tienda/${p.seller.id}`} className="flex items-center gap-2 px-4 py-2.5 hover:bg-hover">
                            <Icon name="user" className="w-4 h-4" /> Más de {p.seller.name}
                          </Link>
                        )}
                        {isSuper && p.createdAt && (
                          <div className="border-t border-line px-4 py-2 text-xs text-muted">
                            🗓 Subido {new Date(p.createdAt).toLocaleDateString("es-AR")}
                            {p.updatedAt && new Date(p.updatedAt) - new Date(p.createdAt) > 60000 ? ` · act. ${new Date(p.updatedAt).toLocaleDateString("es-AR")}` : ""}
                          </div>
                        )}
                        {isSuper &&
                          (confirmDel === p.id ? (
                            <div className="flex items-center gap-2 border-t border-line px-4 py-2">
                              <span className="flex-1 text-xs">¿Eliminar?</span>
                              <button onClick={() => superDeleteProduct(p)} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">Sí</button>
                              <button onClick={() => setConfirmDel(null)} className="rounded-lg border border-line px-2.5 py-1 text-xs">No</button>
                            </div>
                          ) : (
                            <button onClick={() => setConfirmDel(p.id)} className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-left text-red-600 hover:bg-hover dark:text-red-400">
                              <Icon name="trash" className="w-4 h-4" /> Eliminar
                            </button>
                          ))}
                      </div>
                    )}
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

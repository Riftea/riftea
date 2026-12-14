"use client";
// Tienda pública de un vendedor: su catálogo (contenido, fondos de pantalla de compu y de celular).
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import Icon from "@/components/ui/icons";
import ProductCover from "@/components/products/ProductCover";
import CartBar from "@/components/products/CartBar";
import { useCart, addToCart } from "@/lib/cart";
import { formatARS } from "@/lib/commerce";
import { typeInfo } from "@/lib/product-catalog";
import useOwnedProducts from "@/hooks/useOwnedProducts";

export default function TiendaPage() {
  const { id } = useParams();
  const { data: session } = useSession();
  const { lines: cart } = useCart();
  const owned = useOwnedProducts();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const res = await fetch(`/api/stores/${id}`, { cache: "no-store" });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || "No se pudo cargar la tienda");
        setData(j);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  const types = useMemo(() => {
    const set = new Map();
    for (const p of data?.items || []) set.set(p.type, (set.get(p.type) || 0) + 1);
    return [...set.entries()];
  }, [data]);
  const items = (data?.items || []).filter((p) => !filter || p.type === filter);
  const isMine = session?.user?.id && session.user.id === id;

  function buy(p) {
    const r = addToCart(p);
    if (!r.ok) {
      setToast({ text: r.error, ok: false });
    } else {
      setToast({ text: `"${p.title}" quedó en el carrito. Pagá desde la barra de abajo.`, ok: true });
    }
    setTimeout(() => setToast(null), 3500);
  }

  if (error) {
    return (
      <div className="min-h-screen bg-app app-glow text-fg">
        <div className="max-w-3xl mx-auto px-4 py-20 text-center">
          <p className="text-lg font-semibold">{error}</p>
          <Link href="/marketplace" className="mt-4 inline-block text-orange-600 dark:text-orange-400 hover:underline">
            Volver al marketplace
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-app app-glow">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 animate-pulse">
          <div className="h-28 rounded-2xl bg-card ring-1 ring-line" />
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="aspect-[9/16] rounded-2xl bg-card ring-1 ring-line" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const s = data.seller;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* Encabezado de la tienda */}
        <section className="rounded-2xl bg-card ring-1 ring-line p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="flex items-center gap-4 min-w-0">
            {s.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.image} alt="" className="h-16 w-16 sm:h-20 sm:w-20 rounded-full object-cover ring-2 ring-orange-500/60" />
            ) : (
              <span className="h-16 w-16 sm:h-20 sm:w-20 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center text-2xl font-bold">
                {s.name?.[0] || "?"}
              </span>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-subtle">Tienda</div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight truncate">{s.name}</h1>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted [&>span+span]:before:content-['·'] [&>span+span]:before:mr-3 [&>span+span]:before:text-subtle">
                <span>
                  {data.stats.products} {data.stats.products === 1 ? "producto" : "productos"}
                </span>
                {data.stats.sales > 0 && (
                  <span>
                    {data.stats.sales} {data.stats.sales === 1 ? "venta" : "ventas"}
                  </span>
                )}
                {s.memberSince && <span>En Riftea desde {new Date(s.memberSince).toLocaleDateString("es-AR", { month: "long", year: "numeric" })}</span>}
              </div>
            </div>
          </div>
          <div className="sm:ml-auto flex items-center gap-2">
            {isMine && (
              <Link
                href="/ventas/publicar"
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-sm font-semibold text-white"
              >
                <Icon name="plus" className="w-4 h-4" /> Publicar
              </Link>
            )}
            <ShareLink name={s.name} />
          </div>
        </section>

        {/* Filtro por tipo */}
        {types.length > 1 && (
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              onClick={() => setFilter("")}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                !filter ? "bg-orange-500 text-white" : "bg-card ring-1 ring-line text-muted hover:text-fg"
              }`}
            >
              Todo ({data.items.length})
            </button>
            {types.map(([t, n]) => (
              <button
                key={t}
                onClick={() => setFilter(t)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  filter === t ? "bg-orange-500 text-white" : "bg-card ring-1 ring-line text-muted hover:text-fg"
                }`}
              >
                {typeInfo(t).icon} {typeInfo(t).short || typeInfo(t).label} ({n})
              </button>
            ))}
          </div>
        )}

        {/* Catálogo */}
        {items.length === 0 ? (
          <div className="mt-8 rounded-2xl bg-card ring-1 ring-line px-6 py-14 text-center">
            <p className="font-semibold">{isMine ? "Todavía no tenés contenido publicado." : "Esta tienda todavía no tiene contenido."}</p>
            {isMine && (
              <Link href="/ventas/publicar" className="mt-3 inline-block text-sm font-medium text-orange-600 dark:text-orange-400 hover:underline">
                Publicar mi primer contenido
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {items.map((p) => (
              <StoreCard
                key={p.id}
                p={p}
                inCart={cart.some((c) => c.id === p.id)}
                owned={owned.has(p.id)}
                mine={isMine}
                onBuy={() => buy(p)}
              />
            ))}
          </div>
        )}

        {cart.length > 0 && <div className="h-24" aria-hidden />}
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-lg shadow-xl text-sm font-medium text-white ${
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

/* Tarjeta del catálogo: los packs de imágenes se ven como pantalla de celular, difuminados si el vendedor lo eligió */
function StoreCard({ p, inCart, owned, mine, onBuy }) {
  const previews = Array.isArray(p.previews) ? p.previews : [];
  const isPack = previews.length > 0;
  const first = previews[0];

  return (
    <article className="group flex flex-col">
      <Link href={`/marketplace/${p.id}`} className="relative block" onContextMenu={(e) => isPack && e.preventDefault()}>
        {isPack ? (
          <div className="relative aspect-[9/16] overflow-hidden rounded-[1.4rem] bg-hover ring-4 ring-black/80 dark:ring-white/10 shadow-lg transition-transform duration-200 group-hover:-translate-y-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={first.url}
              alt=""
              draggable={false}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover pointer-events-none select-none"
            />
            {/* "isla" del celular */}
            <span className="absolute top-2 left-1/2 -translate-x-1/2 h-1.5 w-10 rounded-full bg-black/70" />
            {first.blurred && (
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">🔒 Se ve al comprar</span>
              </span>
            )}
            {previews.length > 1 && (
              <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">
                {previews.length} fondos
              </span>
            )}
          </div>
        ) : (
          <div className="transition-transform duration-200 group-hover:-translate-y-1">
            <ProductCover product={p} />
          </div>
        )}
        {owned && (
          <span className="absolute top-3 left-3 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">✓ Ya lo tenés</span>
        )}
      </Link>

      <Link href={`/marketplace/${p.id}`} className="mt-2.5">
        <h3 className="text-sm font-semibold leading-snug line-clamp-2 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
          {p.title}
        </h3>
      </Link>
      <div className="mt-1 text-[15px] font-bold tabular-nums">{formatARS(p.priceCents)}</div>

      {mine ? (
        <Link
          href={`/ventas/publicar?id=${p.id}`}
          className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-hover hover:bg-black/10 dark:hover:bg-white/10 px-3 py-2 text-sm font-semibold"
        >
          <Icon name="edit" className="w-4 h-4" /> Editar
        </Link>
      ) : owned ? (
        <Link
          href="/mis-compras"
          className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
        >
          <Icon name="download" className="w-4 h-4" /> Descargar
        </Link>
      ) : (
        <button
          onClick={onBuy}
          className={`mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
            inCart
              ? "bg-orange-500/15 text-orange-700 dark:text-orange-300 hover:bg-orange-500/25"
              : "bg-orange-500 hover:bg-orange-600 text-white shadow-sm shadow-orange-500/20"
          }`}
        >
          <Icon name={inCart ? "check" : "cart"} className="w-4 h-4" />
          {inCart ? "En el carrito" : "Comprar"}
        </button>
      )}
    </article>
  );
}

/* Compartir la tienda: menú del celular o copiar el link */
function ShareLink({ name }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Tienda de ${name} en Riftea`, text: `Mirá el catálogo de ${name} en Riftea`, url });
        return;
      }
    } catch {
      return; // canceló el menú de compartir
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }
  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex items-center gap-1.5 rounded-xl bg-hover hover:bg-black/10 dark:hover:bg-white/10 px-4 py-2 text-sm font-semibold"
    >
      <Icon name={copied ? "check" : "share"} className="w-4 h-4" /> {copied ? "Link copiado" : "Compartir"}
    </button>
  );
}

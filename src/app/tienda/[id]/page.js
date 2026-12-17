"use client";
// Tienda pública de un vendedor: su catálogo (contenido, fondos de pantalla de compu y de celular).
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import Icon from "@/components/ui/icons";
import ShareButton from "@/components/ui/ShareButton";
import FollowButton from "@/components/store/FollowButton";
import FitImage from "@/components/ui/FitImage";
import ImageFramer from "@/components/ui/ImageFramer";
import Tip from "@/components/tikito/Tip";
import { uploadPublicImage } from "@/lib/upload-client";
import ProductCover from "@/components/products/ProductCover";
import CartBar from "@/components/products/CartBar";
import { useCart, addToCart } from "@/lib/cart";
import { formatARS } from "@/lib/commerce";
import { typeInfo, categoryLabel } from "@/lib/product-catalog";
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
  const [tab, setTab] = useState("contenido");
  // Portada: la edita el dueño o el superadmin (tocar, soltar una imagen o Ctrl+V)
  const [bannerEdit, setBannerEdit] = useState(null); // null | { file: File | null }
  const [bannerFile, setBannerFile] = useState(null);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [coverOver, setCoverOver] = useState(false);
  const [privBusy, setPrivBusy] = useState(false);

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

  const isOwner = !!(session?.user?.id && session.user.id === id);
  // "Ver como me ven": el dueño mira su tienda como el público (sin panel ni botones de edición)
  const [asVisitor, setAsVisitor] = useState(false);
  // El dueño y el superadmin ven todo (oculto, en revisión, rechazado); el resto, solo lo público
  const showAll = !!data?.full && !asVisitor;
  const isPublicItem = (p) => !p.isPrivate && (p.listingStatus || "APPROVED") === "APPROVED";
  const allItems = useMemo(() => (data?.items || []).filter((p) => showAll || isPublicItem(p)), [data, showAll]);
  const types = useMemo(() => {
    const set = new Map();
    for (const p of allItems) set.set(p.type, (set.get(p.type) || 0) + 1);
    return [...set.entries()];
  }, [allItems]);
  const items = allItems.filter((p) => !filter || p.type === filter);
  const isSuperViewer = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const canManage = !asVisitor && (isOwner || isSuperViewer);

  async function removeProduct(p) {
    const ok = window.confirm(
      `¿Eliminar "${p.title}"?\n\nSi alguien ya lo compró, lo sigue pudiendo descargar, pero deja de estar a la venta. No se puede deshacer.`
    );
    if (!ok) return;
    const r = await fetch(`/api/products/${p.id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setToast({ text: j?.error || "No se pudo eliminar", ok: false });
    } else {
      setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== p.id) } : d));
      setToast({ text: "Contenido eliminado.", ok: true });
    }
    setTimeout(() => setToast(null), 3000);
  }
  const isMine = isOwner && !asVisitor;
  const canEditBanner = !asVisitor && (isOwner || String(session?.user?.role || "").toUpperCase() === "SUPERADMIN");

  function openBannerWith(file) {
    if (!file || !/^image\//.test(file.type)) return;
    setBannerFile(null);
    setBannerEdit({ file });
  }

  // Ctrl+V en la página (si no está abierto el editor, que tiene su propio pegado)
  useEffect(() => {
    if (!canEditBanner || bannerEdit) return;
    const onPaste = (e) => {
      if (e.target?.closest?.("input, textarea, [contenteditable=true]")) return;
      const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
      if (!it) return;
      e.preventDefault();
      openBannerWith(it.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [canEditBanner, bannerEdit]);

  async function togglePrivate() {
    const next = !data?.seller?.storePrivate;
    setPrivBusy(true);
    try {
      const r = await fetch(`/api/stores/${id}/privacy`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ private: next }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo cambiar");
      setData((d) => (d ? { ...d, seller: { ...d.seller, storePrivate: j.storePrivate } } : d));
      setToast({
        text: next ? "Privado: solo entra quien tenga el link o el QR." : "Público: tu contenido vuelve a aparecer en Riftea.",
        ok: true,
      });
    } catch (e) {
      setToast({ text: e.message, ok: false });
    } finally {
      setPrivBusy(false);
      setTimeout(() => setToast(null), 3500);
    }
  }

  async function saveBanner(remove = false) {
    setBannerBusy(true);
    try {
      const url = remove ? null : await uploadPublicImage(bannerFile, "portada.webp");
      const r = await fetch(`/api/stores/${id}/banner`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo guardar la portada");
      setData((d) => (d ? { ...d, seller: { ...d.seller, bannerUrl: j.bannerUrl } } : d));
      setBannerEdit(null);
      setBannerFile(null);
      setToast({ text: remove ? "Volviste a la portada de Riftea." : "Portada actualizada.", ok: true });
    } catch (e) {
      setToast({ text: e.message, ok: false });
    } finally {
      setBannerBusy(false);
      setTimeout(() => setToast(null), 3000);
    }
  }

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
              <div key={i} className="aspect-[2/3] rounded-2xl bg-card ring-1 ring-line" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const s = data.seller;
  const packs = allItems.filter((p) => Array.isArray(p.previews) && p.previews.length);
  const gallery = packs.flatMap((p) => p.previews.map((pv, i) => ({ ...pv, product: p, key: `${p.id}-${i}` })));
  const cats = [...new Set(allItems.map((p) => categoryLabel(p.category)).filter(Boolean))];
  const mainCat = cats[0] || null;
  const raffles = (data.raffles || []).filter((r) => showAll || isPublicItem(r));
  const TABS = [
    ["contenido", "Contenido"],
    ...(gallery.length ? [["galeria", "Galería"]] : []),
    ...(raffles.length ? [["sorteos", "Sorteos"]] : []),
    ["planes", "Planes"],
  ];

  return (
    <div className="min-h-screen bg-app text-fg">
      {/* Portada */}
      <div className="max-w-6xl mx-auto sm:px-6 sm:pt-4">
        <div
          className={`group relative h-32 sm:h-44 overflow-hidden sm:rounded-t-3xl ${s.bannerUrl ? "bg-hover" : "store-cover"} ${
            coverOver ? "ring-4 ring-orange-400/60" : ""
          }`}
          onDragOver={canEditBanner ? (e) => { e.preventDefault(); setCoverOver(true); } : undefined}
          onDragLeave={canEditBanner ? () => setCoverOver(false) : undefined}
          onDrop={
            canEditBanner
              ? (e) => {
                  e.preventDefault();
                  setCoverOver(false);
                  openBannerWith(e.dataTransfer?.files?.[0]);
                }
              : undefined
          }
        >
          {s.bannerUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
          {canEditBanner && (
            <button
              type="button"
              onClick={() => setBannerEdit({ file: null })}
              className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-black/70"
              title="Tocá, soltá una imagen encima o pegala con Ctrl+V"
            >
              📷 Cambiar portada
            </button>
          )}
          {coverOver && (
            <div className="absolute inset-0 flex items-center justify-center bg-orange-500/20 text-sm font-semibold text-white">
              Soltá la imagen para usarla de portada
            </div>
          )}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Cabecera del perfil */}
        <section className="relative -mt-12 sm:-mt-16 flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-5">
          {s.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.image} alt="" className="h-24 w-24 sm:h-32 sm:w-32 rounded-full object-cover ring-4 ring-[var(--app-bg)] shadow-lg bg-card" />
          ) : (
            <span className="h-24 w-24 sm:h-32 sm:w-32 rounded-full ring-4 ring-[var(--app-bg)] shadow-lg bg-gradient-to-br from-violet-600 to-orange-500 text-white flex items-center justify-center text-4xl font-extrabold">
              {s.name?.[0]?.toUpperCase() || "?"}
            </span>
          )}
          <div className="min-w-0 flex-1 sm:pt-[4.75rem]">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{s.name}</h1>
              {s.verified && <VerifiedBadge />}
              {mainCat && (
                <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-sm font-semibold text-violet-800 dark:text-violet-200">{mainCat}</span>
              )}
              <ShareButton
                title={`Tienda de ${s.name}`}
                text={`Mirá la tienda de ${s.name} en Riftea: contenido digital que suma tickets para los sorteos.`}
                variant="ghost"
                size="sm"
                className="text-muted hover:text-fg"
                label=""
              />
            </div>
            <div className="mt-2">
              <FollowButton organizerId={id} isOwner={isMine} />
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted">
              <span><b className="text-fg">{data.stats.products}</b> {data.stats.products === 1 ? "contenido" : "contenidos"}</span>
              {data.stats.sales > 0 && <span><b className="text-fg">{data.stats.sales}</b> {data.stats.sales === 1 ? "venta" : "ventas"}</span>}
              {raffles.length > 0 && <span><b className="text-fg">{raffles.length}</b> {raffles.length === 1 ? "sorteo" : "sorteos"}</span>}
              {s.memberSince && (
                <span>En Riftea desde {new Date(s.memberSince).toLocaleDateString("es-AR", { month: "long", year: "numeric" })}</span>
              )}
            </div>
            {canEditBanner && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!s.storePrivate}
                  onClick={togglePrivate}
                  disabled={privBusy}
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 font-semibold ring-1 disabled:opacity-50 ${
                    s.storePrivate ? "bg-violet-600 text-white ring-violet-600" : "bg-card text-fg ring-line hover:bg-hover"
                  }`}
                >
                  <span className={`relative inline-block h-4 w-7 rounded-full ${s.storePrivate ? "bg-white/40" : "bg-line"}`}>
                    <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all ${s.storePrivate ? "left-3.5" : "left-0.5"}`} />
                  </span>
                  {s.storePrivate ? "🔒 Privado" : "🌐 Público"}
                </button>
                <Tip>Privado: tu tienda, tu contenido y tus sorteos no aparecen en el marketplace ni en Sorteos. Se entra solo con tu link o QR.</Tip>
                <span className="text-muted">
                  {s.storePrivate
                    ? "No aparece en el marketplace, sorteos ni inicio. Se entra solo con tu link o QR."
                    : "Tu contenido y tus sorteos aparecen en todo Riftea."}
                </span>
              </div>
            )}
          </div>
          {isMine && (
            <div className="flex gap-2 sm:pt-[4.75rem]">
              <Link href="/ventas/publicar" className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-sm font-semibold text-white">
                <Icon name="plus" className="w-4 h-4" /> Crear
              </Link>
              <Link href="/perfil" className="inline-flex items-center gap-1.5 rounded-xl bg-card ring-1 ring-line hover:bg-hover px-4 py-2 text-sm font-semibold">
                <Icon name="edit" className="w-4 h-4" /> Mi perfil
              </Link>
            </div>
          )}
        </section>

        {isMine && <CreatorPanel onPreview={() => { setAsVisitor(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}

        {/* Pestañas */}
        <nav className="mt-6 flex justify-center gap-1 sm:gap-6 border-b border-line overflow-x-auto [scrollbar-width:none]">
          {TABS.map(([v, label]) => (
            <button
              key={v}
              onClick={() => setTab(v)}
              className={`shrink-0 px-3 py-2.5 text-[15px] font-semibold border-b-2 -mb-px transition-colors ${
                tab === v ? "border-violet-600 text-violet-700 dark:text-violet-300" : "border-transparent text-muted hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="py-6 sm:py-8">
          {/* ===== Contenido ===== */}
          {tab === "contenido" && (
            <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
              <aside className="grid grid-cols-1 gap-3 lg:gap-4 lg:sticky lg:top-24 self-start">
                {cats.length > 0 && (
                  <div className="rounded-2xl bg-card ring-1 ring-line p-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-subtle mb-2.5">Categorías</div>
                    <div className="flex flex-wrap gap-2">
                      {cats.map((c) => (
                        <span key={c} className="rounded-xl bg-violet-500/12 px-3 py-1.5 text-sm font-semibold text-violet-800 dark:text-violet-200">{c}</span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="rounded-2xl bg-card ring-1 ring-line p-4 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/riftea-icon.svg" alt="" className="h-9 w-9" />
                  <div className="text-sm">
                    <b className="text-fg">× {data.stats.sales}</b> <span className="text-muted">tickets regalados con sus ventas</span>
                  </div>
                </div>
                {types.length > 1 && (
                  <div className="hidden lg:block rounded-2xl bg-card ring-1 ring-line p-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-subtle mb-2.5">Tipo</div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setFilter("")}
                        className={`rounded-full px-3 py-1.5 text-sm font-medium ${!filter ? "bg-orange-500 text-white" : "bg-hover text-muted hover:text-fg"}`}
                      >
                        Todo ({allItems.length})
                      </button>
                      {types.map(([t, n]) => (
                        <button
                          key={t}
                          onClick={() => setFilter(t)}
                          className={`rounded-full px-3 py-1.5 text-sm font-medium ${filter === t ? "bg-orange-500 text-white" : "bg-hover text-muted hover:text-fg"}`}
                        >
                          {typeInfo(t).icon} {typeInfo(t).short || typeInfo(t).label} ({n})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </aside>

              <div>
                {types.length > 1 && (
                  <div className="lg:hidden -mx-4 px-4 mb-4 flex gap-2 overflow-x-auto [scrollbar-width:none]">
                    <button
                      onClick={() => setFilter("")}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${!filter ? "bg-orange-500 text-white" : "bg-card ring-1 ring-line text-muted"}`}
                    >
                      Todo ({allItems.length})
                    </button>
                    {types.map(([t, n]) => (
                      <button
                        key={t}
                        onClick={() => setFilter(t)}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${filter === t ? "bg-orange-500 text-white" : "bg-card ring-1 ring-line text-muted"}`}
                      >
                        {typeInfo(t).icon} {typeInfo(t).short || typeInfo(t).label} ({n})
                      </button>
                    ))}
                  </div>
                )}
                {items.length === 0 ? (
                  <div className="rounded-2xl bg-card ring-1 ring-line px-6 py-14 text-center">
                    <p className="font-semibold">{isMine ? "Todavía no tenés contenido publicado." : "Esta tienda todavía no tiene contenido."}</p>
                    {isMine && (
                      <Link href="/ventas/publicar" className="mt-3 inline-block text-sm font-medium text-orange-600 dark:text-orange-400 hover:underline">
                        Publicar mi primer contenido
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                    {items.map((p) => (
                      <StoreCard
                        key={p.id}
                        p={p}
                        inCart={cart.some((c) => c.id === p.id)}
                        owned={owned.has(p.id)}
                        mine={isMine}
                        manage={canManage}
                        onDelete={() => removeProduct(p)}
                        onBuy={() => buy(p)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===== Galería: todas las imágenes de sus packs, difuminadas hasta comprar ===== */}
          {tab === "galeria" && (
            <div>
              <p className="mb-4 text-sm text-muted">
                🔒 Las imágenes se ven difuminadas: al comprar el pack te llegan completas y en alta calidad.
              </p>
              <div className="columns-2 sm:columns-3 lg:columns-4 gap-3 [&>*]:mb-3">
                {gallery.map((g) => (
                  <Link
                    key={g.key}
                    href={`/marketplace/${g.product.id}`}
                    className="group relative block overflow-hidden rounded-2xl ring-1 ring-line bg-hover break-inside-avoid"
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={g.url} alt="" draggable={false} loading="lazy" className="w-full h-auto select-none pointer-events-none" />
                    <span className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 rounded-xl bg-black/55 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur opacity-90 group-hover:opacity-100">
                      <span className="truncate">{g.product.title}</span>
                      <span className="shrink-0">{owned.has(g.product.id) ? "✓ Tuyo" : g.blurred ? "🔒" : formatARS(g.product.priceCents)}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* ===== Sorteos que organiza ===== */}
          {tab === "sorteos" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {raffles.map((r) => {
                const open = ["ACTIVE", "PUBLISHED"].includes(r.status);
                const left = r.maxParticipants ? Math.max(0, r.maxParticipants - r.participants) : null;
                return (
                  <Link key={r.id} href={`/sorteo/${r.id}`} className="group rounded-2xl bg-card ring-1 ring-line overflow-hidden hover:shadow-lg transition">
                    <div className="relative aspect-[4/3] bg-hover overflow-hidden">
                      {r.imageUrl && <FitImage src={r.imageUrl} imgClassName="group-hover:scale-[1.03] transition-transform" />}
                      {showAll && (r.isPrivate || (r.listingStatus && r.listingStatus !== "APPROVED")) && (
                        <span className="absolute top-2 left-2 rounded-full bg-gray-800/90 px-2 py-0.5 text-[10px] font-bold text-white">
                          {r.listingStatus === "PENDING" ? "⏳ En revisión" : r.listingStatus === "REJECTED" ? "❌ Rechazado" : "🔗 No listado"}
                        </span>
                      )}
                    </div>
                    <div className="p-4">
                      <div className="font-semibold leading-snug line-clamp-2">{r.title}</div>
                      <div className="mt-1.5 text-sm text-muted">
                        {open ? (left != null ? `Abierto · quedan ${left} tickets` : "Abierto") : r.status === "READY_TO_DRAW" ? "Sorteándose" : "Sorteado"}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* ===== Planes (próximamente: suscripción mensual) ===== */}
          {tab === "planes" && (
            <div className="max-w-xl mx-auto rounded-3xl bg-card ring-1 ring-line p-6 sm:p-8 text-center">
              <div className="text-4xl">💜</div>
              <h2 className="mt-2 text-xl font-extrabold">Suscripción mensual</h2>
              <p className="mt-1 text-sm text-muted">
                Próximamente vas a poder apoyar a <b className="text-fg">{s.name}</b> todos los meses.
              </p>
              <ul className="mt-5 space-y-2 text-left text-sm">
                <li className="flex gap-2"><span>🎟️</span> <span>Un ticket de regalo por mes para los sorteos</span></li>
                <li className="flex gap-2"><span>🖼️</span> <span>La galería completa sin difuminar</span></li>
                <li className="flex gap-2"><span>⭐</span> <span>Contenido exclusivo para suscriptores</span></li>
              </ul>
              <button disabled className="mt-6 w-full rounded-xl bg-violet-600 px-4 py-3 font-semibold text-white opacity-60 cursor-not-allowed">
                Próximamente
              </button>
            </div>
          )}
        </div>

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

      {isOwner && asVisitor && (
        <div className="fixed inset-x-0 bottom-4 z-[65] flex justify-center px-4">
          <div className="flex items-center gap-3 rounded-full bg-gray-900/90 px-4 py-2 text-sm text-white shadow-xl backdrop-blur">
            👀 Así ve tu tienda el público
            <button type="button" onClick={() => setAsVisitor(false)} className="rounded-full bg-orange-500 px-3 py-1 font-semibold hover:bg-orange-600">
              Volver
            </button>
          </div>
        </div>
      )}

      {/* Editor de portada */}
      {bannerEdit && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-elev ring-1 ring-line p-5 text-fg">
            <h3 className="text-lg font-bold">Portada del perfil</h3>
            <p className="mt-1 mb-4 text-xs text-muted">
              Tocá para elegir, soltá una imagen o pegala con Ctrl+V. Arrastrala para encuadrar. En el celular se ve el centro.
            </p>
            <ImageFramer
              key={bannerEdit.file ? `${bannerEdit.file.name}-${bannerEdit.file.size}-${bannerEdit.file.lastModified}` : "nueva"}
              aspect={4}
              outWidth={1600}
              fileName="portada.webp"
              label="Portada"
              maxWidthClass="max-w-full"
              initialUrl=""
              initialFile={bannerEdit.file || null}
              onChange={(f) => setBannerFile(f || null)}
            />
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                onClick={() => saveBanner(false)}
                disabled={!bannerFile || bannerBusy}
                className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {bannerBusy ? "Guardando…" : "Guardar portada"}
              </button>
              <button
                onClick={() => {
                  setBannerEdit(null);
                  setBannerFile(null);
                }}
                className="rounded-xl bg-hover px-5 py-2.5 text-sm font-semibold"
              >
                Cancelar
              </button>
              {s.bannerUrl && (
                <button onClick={() => saveBanner(true)} disabled={bannerBusy} className="ml-auto text-xs text-muted hover:text-fg underline">
                  Volver a la portada de Riftea
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        .store-cover {
          background-color: #f3efff;
          background-image: url("/brand/cover-pattern.svg"), linear-gradient(120deg, #f1ecff 0%, #fff4ec 100%);
          background-size: 120px 120px, cover;
          background-repeat: repeat, no-repeat;
        }
        .dark .store-cover {
          background-color: #1b1530;
          background-image: url("/brand/cover-pattern-dark.svg"), linear-gradient(120deg, #1d1631 0%, #261a1c 100%);
        }
      `}</style>
    </div>
  );
}

const STATUS_BADGE = {
  PENDING: { t: "⏳ En revisión", c: "bg-amber-500" },
  REJECTED: { t: "❌ Rechazado", c: "bg-red-600" },
};

function StoreCard({ p, inCart, owned, mine, manage, onDelete, onBuy }) {
  const st = manage ? STATUS_BADGE[p.listingStatus] : null;
  const previews = Array.isArray(p.previews) ? p.previews : [];
  const isPack = previews.length > 0;
  const first = previews[0];

  return (
    <article className="group flex flex-col">
      <Link href={`/marketplace/${p.id}`} className="relative block" onContextMenu={(e) => isPack && e.preventDefault()}>
        {isPack ? (
          <div className="aspect-[2/3] flex items-center justify-center">
          <div className="relative h-full aspect-[9/16] overflow-hidden rounded-[1.4rem] bg-hover ring-4 ring-black/80 dark:ring-white/10 shadow-lg transition-transform duration-200 group-hover:-translate-y-1">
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
      {manage && (
        <div className="mt-1 flex flex-wrap gap-1">
          {(!st || p.isPrivate) && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${p.isPrivate ? "bg-gray-700" : "bg-emerald-600"}`}>
              {p.isPrivate ? "🔗 Oculto" : "🌎 Público"}
            </span>
          )}
          {st && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${st.c}`}>{st.t}</span>}
        </div>
      )}

      {manage ? (
        <div className="mt-2 flex gap-1.5">
          {mine && (
            <Link
              href={`/ventas/publicar?id=${p.id}`}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-hover hover:bg-black/10 dark:hover:bg-white/10 px-3 py-2 text-sm font-semibold"
            >
              <Icon name="edit" className="w-4 h-4" /> Editar
            </Link>
          )}
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar"
            aria-label={`Eliminar ${p.title}`}
            className={`${mine ? "" : "flex-1 "}inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-500/20 dark:text-red-300`}
          >
            🗑{mine ? "" : " Eliminar"}
          </button>
        </div>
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



/* ============ Panel del creador (solo lo ve el dueño) ============ */
function CreatorPanel({ onPreview }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch("/api/me/creator-summary", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j?.ok ? setD(j) : setErr(j?.error || "No se pudo cargar el resumen")))
      .catch(() => setErr("No se pudo cargar el resumen"));
  }, []);
  const money = (c) => `$ ${Math.round((c || 0) / 100).toLocaleString("es-AR")}`;
  const when = (x) => {
    const m = Math.round((Date.now() - new Date(x).getTime()) / 60000);
    if (m < 60) return `hace ${Math.max(1, m)} min`;
    if (m < 1440) return `hace ${Math.round(m / 60)} h`;
    return new Date(x).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
  };
  const st = d?.stats;
  const cards = st
    ? [
        { label: "Ventas del mes", value: money(st.monthCents), sub: `${money(st.totalCents)} en total`, href: "/ventas" },
        { label: "Tickets regalados", value: st.ticketsGifted, sub: `${st.buyers} ${st.buyers === 1 ? "comprador" : "compradores"}`, href: "/ventas" },
        { label: "Sorteos activos", value: st.liveRaffles, sub: `${st.liveParticipations} tickets jugando`, href: "/mis-sorteos" },
        { label: "Para retirar", value: money(st.withdrawableCents), sub: st.onHoldCents ? `${money(st.onHoldCents)} en espera` : "Tu billetera", href: "/billetera" },
      ]
    : [];

  return (
    <section className="mt-6 rounded-3xl border border-line bg-card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-fg">Tu panel</h2>
          <p className="text-xs text-muted">Solo lo ves vos.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onPreview} className="rounded-xl bg-hover px-3 py-2 text-sm font-semibold ring-1 ring-line hover:bg-card">
            👀 Ver como me ven
          </button>
        </div>
      </div>

      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      {!d && !err && <div className="h-24 animate-pulse rounded-2xl bg-hover" />}

      {d && (
        <>
          {st.pending > 0 && (
            <div className="mb-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm text-fg">
              ⏳ Tenés <b>{st.pending}</b> {st.pending === 1 ? "publicación esperando" : "publicaciones esperando"} la revisión de un admin.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map((c) => (
              <Link key={c.label} href={c.href} className="rounded-2xl bg-hover p-4 transition hover:ring-1 hover:ring-orange-400">
                <div className="text-xs text-muted">{c.label}</div>
                <div className="mt-1 text-2xl font-extrabold text-fg">{c.value}</div>
                <div className="mt-0.5 text-[11px] text-subtle">{c.sub}</div>
              </Link>
            ))}
          </div>

          <h3 className="mt-6 mb-2 text-sm font-bold text-fg">Última actividad</h3>
          {d.activity.length === 0 ? (
            <p className="rounded-xl bg-hover px-4 py-3 text-sm text-muted">
              Todavía no hay movimiento. Compartí tu tienda con el botón de compartir o el QR para que lleguen los primeros.
            </p>
          ) : (
            <ul className="divide-y divide-line rounded-2xl bg-hover">
              {d.activity.map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-card/60">
                    <span className="text-lg">{a.kind === "sale" ? "🛒" : "🎟"}</span>
                    <span className="min-w-0 flex-1 truncate">
                      <b>{a.who?.name || "Alguien"}</b> {a.kind === "sale" ? "compró" : "participa en"} <span className="text-muted">{a.title}</span>
                      {a.count > 1 && <span className="text-muted"> · con {a.count} tickets</span>}
                    </span>
                    {a.amountCents ? <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-300">+{money(a.amountCents)}</span> : null}
                    <span className="shrink-0 text-xs text-subtle">{when(a.date)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

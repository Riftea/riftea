"use client";
// Ficha del producto digital: tapa, detalles, vendedor, comprar ahora / agregar al carrito y compartir.

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import { useSession, signIn } from "next-auth/react";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import useOwnedProducts from "@/hooks/useOwnedProducts";
import ProductCover from "@/components/products/ProductCover";
import CartBar from "@/components/products/CartBar";
import { useCart, addToCart, startCheckout } from "@/lib/cart";
import { typeInfo, categoryLabel, ageInfo } from "@/lib/product-catalog";
import { formatARS } from "@/lib/commerce";
import GiftAccessPanel from "@/components/admin/GiftAccessPanel";
import ShareButton from "@/components/ui/ShareButton";
import RateBox from "@/components/products/RateBox";

export default function MarketplaceProductDetailPage() {
  const { id } = useParams();
  const { data: session, status } = useSession();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [shotOpen, setShotOpen] = useState(null);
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
  const { boughtTicketPrice: ticketPrice } = useRaffleConfig(); // 1 ticket = 5 chances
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
  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const [loginAsk, setLoginAsk] = useState(null); // "jugar" | "comprar" | "ver": aviso para iniciar sesión
  const [buyHint, setBuyHint] = useState(false);
  useEffect(() => {
    if (status === "unauthenticated" && new URLSearchParams(window.location.search).get("login") === "1") {
      setLoginAsk(new URLSearchParams(window.location.search).get("next") ? "duelo" : p?.type === "GAME" ? "jugar" : "ver");
    }
  }, [status, p?.type]);
  // Tocar la tapa: si lo tiene, lo abre; si no inició sesión, se lo pide; si no lo tiene, lo lleva a comprar
  function onCoverTap() {
    if (!p) return;
    if (isOwned || isMine) {
      window.location.href = p.playable ? `/jugar/${p.id}?from=/marketplace/${p.id}` : "/mis-compras";
      return;
    }
    if (status !== "authenticated") return setLoginAsk(p.type === "GAME" ? "jugar" : "ver");
    setBuyHint(true);
    document.getElementById("buy-box")?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => setBuyHint(false), 4000);
  }
  const [access, setAccess] = useState(null); // links del superadmin para revisar el contenido
  const [accessBusy, setAccessBusy] = useState(false);
  async function openAccess() {
    setAccessBusy(true);
    try {
      const r = await fetch(`/api/admin/products/${p.id}/access`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || "No se pudo abrir");
      setAccess(j);
    } catch (e) {
      setNote(e.message);
    } finally {
      setAccessBusy(false);
    }
  }
  const hasShots = Array.isArray(p?.shots) && p.shots.length > 0;
  const tickets = p && ticketPrice ? Math.floor(p.priceCents / (ticketPrice * 100)) : 0;

  function onAdd() {
    const r = addToCart(p);
    setNote(r.ok ? "Agregado al carrito ✓" : r.error);
    setTimeout(() => setNote(""), 2500);
  }

  async function buyNow() {
    if (status !== "authenticated") {
      setLoginAsk("comprar");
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

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      {loginAsk && <LoginPrompt reason={loginAsk} type={p?.type} onClose={() => setLoginAsk(null)} />}
      <div className="max-w-5xl mx-auto px-4 pt-6 pb-32 space-y-6">
        <BackButton type={p?.type} />

        {loading && <div className="rounded-xl border border-line bg-card p-6">Cargando…</div>}
        {err && <div className="rounded-xl bg-red-500/15 border border-red-400/30 p-4 text-red-900 dark:text-red-100">{err}</div>}

        {/* Estado de revisión y visibilidad (lo ven el vendedor y los admins) */}
        {p && p.listingStatus && p.listingStatus !== "APPROVED" && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              p.listingStatus === "REJECTED"
                ? "border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-200"
                : "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
            }`}
          >
            {p.listingStatus === "PENDING" ? (
              <><b>⏳ En revisión.</b> Un admin tiene que aprobarlo antes de que se pueda comprar. Mientras tanto solo lo ves vos.</>
            ) : (
              <>
                <b>✕ Rechazado.</b> {p.listingReason ? `Motivo: ${p.listingReason}` : "Editalo y volvé a enviarlo."}{" "}
                {isMine && <Link href={`/ventas/publicar?id=${p.id}`} className="underline font-semibold">Editar</Link>}
              </>
            )}
          </div>
        )}
        {p && p.isPrivate && p.listingStatus === "APPROVED" && isMine && (
          <div className="rounded-xl border border-line bg-card px-4 py-3 text-sm text-muted">
            {p.listingLocked ? (
              <>🔗 <b className="text-fg">Sin listar por la moderación:</b> no aparece en el marketplace, pero se puede comprar con el link de esta página.{p.listingLockedNote ? ` Motivo: ${p.listingLockedNote}` : ""}</>
            ) : (
              <>🔗 <b className="text-fg">Oculto:</b> no aparece en el marketplace. Compartí el link de esta página para venderlo.</>
            )}
          </div>
        )}

        {p && (
          <div className="grid md:grid-cols-[280px_1fr] md:grid-rows-[auto_1fr] gap-8 items-start">
            <div className="mx-auto w-56 md:w-full">
              <button type="button" onClick={onCoverTap} className="relative block w-full text-left" aria-label={p.type === "GAME" ? "Jugar" : "Ver contenido"}>
                <ProductCover product={p} className="w-full" />
                <span className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-black/70 px-4 py-2 text-sm font-extrabold text-white shadow-lg backdrop-blur">
                  {p.type === "GAME" ? "▶ Tocá para jugar" : isOwned || isMine ? "📖 Abrir" : "👀 Ver contenido"}
                </span>
              </button>
              {/* Capturas en miniatura abajo de la portada */}
              {hasShots && (
                <div className="mt-3 flex justify-center gap-2">
                  {p.shots.map((u, i) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setShotOpen(i)}
                      className="h-20 min-w-0 flex-1 overflow-hidden rounded-lg bg-black ring-1 ring-line hover:ring-2 hover:ring-orange-500 md:h-24"
                      aria-label={`Ver captura ${i + 1}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u} alt={`${p.title}: captura ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Ya es tuyo: botón grande para usarlo, justo abajo de la portada y las capturas */}
            {(isOwned || isMine) && (p.playable || p.fileFormat === "PDF") && (
              <Link
                href={p.playable ? `/jugar/${p.id}?from=/marketplace/${p.id}` : `/leer/${p.id}?from=/marketplace/${p.id}`}
                className="-mt-4 flex w-full items-center justify-center gap-3 rounded-2xl bg-orange-500 py-5 text-2xl font-extrabold text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600 active:scale-[.99] md:col-start-1 md:row-start-2 md:mt-0"
              >
                {p.playable ? "▶ Jugar" : "📖 Leer"}
              </Link>
            )}
            {hasShots && shotOpen !== null && (
              <ShotViewer shots={p.shots} index={shotOpen} title={p.title} onChange={setShotOpen} />
            )}

            <div className="space-y-5 md:col-start-2 md:row-span-2 md:row-start-1">
              <div className="space-y-2">
                <div className="text-xs text-muted">
                  {typeInfo(p.type).icon} {typeInfo(p.type).short || typeInfo(p.type).label}
                  {categoryLabel(p.category) ? ` · ${categoryLabel(p.category)}` : ""}
                </div>
                <h1 className="text-3xl font-extrabold leading-tight">{p.title}</h1>
                {p.rating?.avg != null ? (
                  <div className="flex items-center gap-1.5 text-sm">
                    <span className="text-amber-400 tracking-tight">
                      {"★".repeat(Math.round(p.rating.avg))}
                      <span className="text-zinc-300 dark:text-zinc-600">{"★".repeat(5 - Math.round(p.rating.avg))}</span>
                    </span>
                    <span className="font-bold">{p.rating.avg.toFixed(1)}</span>
                    <span className="text-muted">({p.rating.count} calificaciones)</span>
                  </div>
                ) : null}
                {p.seller && (
                  <div className="flex items-center gap-2 text-sm text-fg/85">
                    {p.seller.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.seller.image} alt="" className="h-6 w-6 rounded-full object-cover" />
                    ) : (
                      <span className="h-6 w-6 rounded-full bg-hover flex items-center justify-center text-xs">
                        {p.seller.name?.[0] || "?"}
                      </span>
                    )}
                    <span>
                      Por{" "}
                      <Link href={`/tienda/${p.seller.id}`} className="font-bold hover:text-orange-600 dark:hover:text-orange-400 hover:underline">
                        {p.seller.name}
                      </Link>
                      {p.seller.verified && <VerifiedBadge className="ml-1.5" />}
                    </span>
                    {p.salesCount > 0 && <span className="text-subtle">· {p.salesCount} {p.salesCount === 1 ? "venta" : "ventas"}</span>}
                  </div>
                )}
              </div>

              {/* Precio + acciones */}
              <div className="rounded-2xl border border-line bg-card p-5 space-y-4">
                <div className="flex items-end justify-between gap-3">
                  <div className={`${isOwned || isMine ? "text-lg text-muted" : "text-3xl"} font-extrabold tabular-nums`}>{formatARS(p.priceCents)}</div>
                </div>

                {isMine ? (
                  <div className="space-y-2">
                    <p className="text-sm text-sky-800 dark:text-sky-200">
                      Es tu producto · {p.salesCount || 0} {p.salesCount === 1 ? "venta" : "ventas"}
                    </p>
                    <div className="grid sm:grid-cols-2 gap-2">
                      <Link href={`/ventas/publicar?id=${p.id}`} className="text-center px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 font-bold">
                        ✏️ Editar
                      </Link>
                      <Link href="/ventas" className="text-center px-4 py-3 rounded-xl bg-hover hover:bg-hover font-semibold">
                        Ver mis ventas
                      </Link>
                    </div>
                  </div>
                ) : isOwned ? (
                  <div className="space-y-2">
                    <p className="text-sm text-emerald-800 dark:text-emerald-200">✓ Ya lo tenés.</p>
                    <RateBox productId={p.id} />
                    <Link href="/mis-compras" className="block text-center px-4 py-2.5 rounded-xl bg-hover hover:opacity-90 text-sm font-semibold">
                      ⬇ Descargar
                    </Link>
                  </div>
                ) : p.isActive === false ? (
                  <p className="rounded-xl bg-hover px-4 py-3 text-sm text-muted">
                    Este contenido ya no está a la venta. Quienes lo compraron lo siguen teniendo en “Mis compras”.
                  </p>
                ) : (
                  <div id="buy-box" className={`grid sm:grid-cols-2 gap-2 rounded-2xl transition ${buyHint ? "ring-4 ring-orange-400 ring-offset-4 ring-offset-transparent" : ""}`}>
                    {buyHint && (
                      <p className="sm:col-span-2 text-center text-sm font-bold text-orange-700 dark:text-orange-300">
                        {p.type === "GAME" ? "🎮 Compralo y lo jugás al toque" : "Compralo y lo tenés al toque"}
                      </p>
                    )}
                    <button
                      onClick={buyNow}
                      disabled={busy}
                      className="px-4 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 font-bold disabled:opacity-60"
                    >
                      {busy ? "Abriendo…" : "Comprar ahora"}
                    </button>
                    <button
                      onClick={onAdd}
                      className={`px-4 py-3 rounded-xl font-semibold ${inCart ? "bg-orange-500/20 text-orange-900 dark:text-orange-100" : "bg-hover hover:bg-hover"}`}
                    >
                      {inCart ? "✓ En el carrito (+1)" : "Agregar al carrito"}
                    </button>
                  </div>
                )}

                {/* 🔑 Código para desbloquearlo gratis (solo si el superadmin cargó uno) */}
                {!isOwned && !isMine && p.type !== "TICKET" && (
                  <UnlockWithCode productId={p.id} loggedIn={status === "authenticated"} onNeedLogin={() => setLoginAsk(p.type === "GAME" ? "jugar" : "ver")} />
                )}

                {/* 🔑 Superadmin: revisar el contenido sin comprarlo */}
                {isSuper && (
                  <div className="rounded-xl border border-violet-400/40 bg-violet-500/10 p-3 space-y-2">
                    <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">🔑 Acceso de superadmin · revisá el contenido sin comprarlo</p>
                    {!access ? (
                      <button
                        onClick={openAccess}
                        disabled={accessBusy}
                        className="w-full rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
                      >
                        {accessBusy ? "Abriendo…" : "Ver el contenido"}
                      </button>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-2 text-sm font-semibold">
                        {access.playable && (
                          <Link href={`/jugar/${p.id}?from=/marketplace/${p.id}`} className="rounded-xl bg-orange-500 px-3 py-2.5 text-center text-white hover:bg-orange-600">
                            🎮 Jugar como el comprador
                          </Link>
                        )}
                        {access.readable && (
                          <Link href={`/leer/${p.id}?from=/marketplace/${p.id}`} className="rounded-xl bg-violet-600 px-3 py-2.5 text-center text-white hover:bg-violet-700">
                            📖 Leer como el comprador
                          </Link>
                        )}
                        {access.fileUrl && (
                          <a href={access.fileUrl} className="rounded-xl bg-hover px-3 py-2.5 text-center ring-1 ring-line hover:bg-card">
                            ⬇ Descargar archivo
                          </a>
                        )}
                        {access.bonusUrl && (
                          <a href={access.bonusUrl} className="rounded-xl bg-hover px-3 py-2.5 text-center ring-1 ring-line hover:bg-card">
                            ⬇ Descargar bonus
                          </a>
                        )}
                        {access.externalUrl && (
                          <button
                            onClick={() => window.open(access.externalUrl, "_blank", "noopener,noreferrer")}
                            className="rounded-xl bg-hover px-3 py-2.5 text-center ring-1 ring-line hover:bg-card"
                          >
                            🔗 Abrir link
                          </button>
                        )}
                        {!access.fileUrl && !access.externalUrl && <p className="text-xs text-muted">Este producto no tiene archivo cargado.</p>}
                      </div>
                    )}
                  </div>
                )}

                {/* 🎁 Superadmin: desbloquear el contenido para otro usuario (no es una venta) */}
                {isSuper && p.type !== "TICKET" && <GiftAccessPanel productId={p.id} />}

                {/* 🙈 Superadmin: ocultar el contenido de Riftea */}
                {isSuper && (
                  <div className="rounded-xl bg-card px-3 py-2 text-xs text-muted ring-1 ring-line">
                    🗓 Subido: <b className="text-fg">{fmtDate(p.createdAt)}</b>
                    {p.updatedAt && Math.abs(new Date(p.updatedAt) - new Date(p.createdAt)) > 60000 && (
                      <> · Actualizado: <b className="text-fg">{fmtDate(p.updatedAt)}</b></>
                    )}
                  </div>
                )}
                {isSuper && <HideToggle product={p} onChange={(active) => setP((x) => ({ ...x, isActive: active }))} />}

                <div className="flex items-center justify-between gap-3">
                  <ShareButton
                    product={{
                      id: p.id,
                      title: p.title,
                      coverUrl: p.coverUrl,
                      price: Math.round((p.priceCents || 0) / 100),
                      tickets,
                      kind: typeInfo(p.type).short || "Contenido",
                      icon: typeInfo(p.type).icon,
                      seller: p.seller?.name || "",
                    }}
                    variant="soft"
                    size="md"
                    className="ring-1 ring-line font-semibold"
                    label="Compartir"
                    align="left"
                  />
                  {note && <span className="text-sm text-emerald-800 dark:text-emerald-200">{note}</span>}
                </div>
              </div>

              {/* Vistas previas del pack */}
              {Array.isArray(p.previews) && p.previews.length > 0 && (
                <div className="rounded-2xl border border-line bg-card p-5">
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <h2 className="font-bold">Lo que trae el pack ({p.previews.length})</h2>
                    <span className="text-xs text-muted">Vistas previas protegidas · al comprar recibís los originales</span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" onContextMenu={(e) => e.preventDefault()}>
                    {p.previews.map((pv, i) => (
                      <div key={pv.url} className="relative overflow-hidden rounded-lg ring-1 ring-line bg-hover select-none">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={pv.url} alt={`Vista previa ${i + 1}`} draggable={false} className="aspect-[3/4] w-full object-cover pointer-events-none" loading="lazy" />
                        {pv.blurred && (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">🔒 Se ve al comprar</span>
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Detalles */}
              <div className="rounded-2xl border border-line bg-card p-5 space-y-3">
                <h2 className="font-bold">Qué incluye</h2>
                {p.description ? (
                  <p className="text-fg whitespace-pre-line leading-relaxed">{p.description}</p>
                ) : (
                  <p className="text-subtle text-sm">El vendedor no agregó descripción.</p>
                )}
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm pt-2">
                  <dt className="text-muted">Formato</dt>
                  <dd>{Array.isArray(p.previews) && p.previews.length ? `Pack de ${p.previews.length} imágenes (.zip)` : p.fileFormat || (p.deliveryLink ? `Link de ${p.deliveryLink}` : typeInfo(p.type).label)}</dd>
                  {p.ageRange && (
                    <>
                      <dt className="text-muted">Edad</dt>
                      <dd>{ageInfo(p.ageRange)?.label || p.ageRange}</dd>
                    </>
                  )}
                  <dt className="text-muted">Entrega</dt>
                  <dd>{p.deliveryLink ? `Link de descarga (${p.deliveryLink}) en Mis compras` : "Descarga inmediata en Mis compras"}</dd>
                  {p.hasBonus && (
                    <>
                      <dt className="text-muted">Bonus</dt>
                      <dd>Incluye archivo extra</dd>
                    </>
                  )}
                </dl>
              </div>

            </div>
          </div>
        )}
      </div>

      <CartBar />
    </div>
  );
}

// Superadmin: bloquear / desbloquear (distinto de "oculto", que es solo-con-link). Quien ya lo tiene lo sigue usando.
function ShotViewer({ shots, index, title, onChange }) {
  const n = shots.length;
  const startX = useRef(null);
  // Deslizar con el dedo: izquierda = siguiente, derecha = anterior
  const onTouchStart = (e) => {
    startX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e) => {
    if (startX.current === null) return;
    const dx = e.changedTouches[0].clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) < 40 || n < 2) return;
    onChange(dx < 0 ? (index + 1) % n : (index + n - 1) % n);
  };
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4"
      onClick={() => onChange(null)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shots[index]} alt={`${title}: captura ${index + 1}`} className="max-h-full max-w-full rounded-xl" />
      {n > 1 && (
        <>
          <button type="button" aria-label="Anterior" onClick={(e) => { e.stopPropagation(); onChange((index + n - 1) % n); }} className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white">‹</button>
          <button type="button" aria-label="Siguiente" onClick={(e) => { e.stopPropagation(); onChange((index + 1) % n); }} className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white">›</button>
        </>
      )}
      <button type="button" aria-label="Cerrar" className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-xl text-white">✕</button>
      {n > 1 && (
        <div className="absolute inset-x-0 bottom-6 flex justify-center gap-1.5">
          {shots.map((u, i) => (
            <span key={u} className={`h-2 rounded-full transition-all ${i === index ? "w-6 bg-white" : "w-2 bg-white/40"}`} />
          ))}
        </div>
      )}
    </div>
  );
}

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });
}

function HideToggle({ product, onChange }) {
  const [busy, setBusy] = useState(false);
  const hidden = product.isActive === false; // bloqueado
  async function toggle() {
    const msg = hidden
      ? "¿Desbloquear este contenido? Vuelve a estar como estaba antes."
      : "¿Bloquear este contenido? No va a aparecer en ningún lado ni se va a poder comprar. Quienes ya lo tienen lo siguen usando.";
    if (!window.confirm(msg)) return;
    setBusy(true);
    const r = await fetch(`/api/admin/products/${product.id}/hide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hidden: !hidden }),
    });
    setBusy(false);
    if (r.ok) onChange(hidden);
    else window.alert("No se pudo cambiar");
  }
  return (
    <div className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${hidden ? "border-red-400/50 bg-red-500/10" : product.isPrivate ? "border-slate-400/50 bg-slate-500/10" : "border-line bg-card"}`}>
      <span className="text-xs font-semibold">
        {hidden ? "⛔ Bloqueado: nadie lo ve ni lo puede comprar" : product.isPrivate ? "🔗 Oculto: solo entra quien tiene el link" : "👁 Público en Riftea"}
      </span>
      <button
        onClick={toggle}
        disabled={busy}
        className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${hidden ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}`}
      >
        {busy ? "…" : hidden ? "Desbloquear" : "Bloquear"}
      </button>
    </div>
  );
}

// "¿Tenés un código?": aparece solo si el contenido tiene código cargado
function UnlockWithCode({ productId, loggedIn, onNeedLogin }) {
  const [hasCode, setHasCode] = useState(false);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    fetch(`/api/products/${productId}/unlock`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setHasCode(!!j.hasCode))
      .catch(() => {});
    // Viene de una raspadita: el código ya cargado
    const c = new URLSearchParams(window.location.search).get("codigo");
    if (c) {
      setCode(c.slice(0, 24));
      setOpen(true);
    }
  }, [productId]);
  if (!hasCode) return null;

  async function submit(e) {
    e.preventDefault();
    if (!loggedIn) return onNeedLogin();
    if (!code.trim()) return;
    setBusy(true);
    setMsg(null);
    const r = await fetch(`/api/products/${productId}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.status === 401) return onNeedLogin();
    if (!r.ok) return setMsg({ ok: false, text: j.error || "No se pudo usar el código" });
    setMsg({ ok: true, text: "🎉 ¡Listo! Ya es tuyo." });
    setTimeout(() => window.location.reload(), 900);
  }

  return (
    <div className="text-center">
      {!open ? (
        <button onClick={() => (loggedIn ? setOpen(true) : onNeedLogin())} className="text-xs font-semibold text-muted underline underline-offset-2 hover:text-fg">
          🔑 Tengo un código
        </button>
      ) : (
        <form onSubmit={submit} className="mx-auto flex max-w-xs gap-2">
          <input
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.slice(0, 24))}
            placeholder="Escribí el código"
            autoCapitalize="characters"
            className="min-w-0 flex-1 rounded-lg border border-line bg-card px-3 py-2 text-sm uppercase tracking-wide"
          />
          <button disabled={busy} className="rounded-lg bg-orange-500 px-3 py-2 text-sm font-bold text-white disabled:opacity-60">
            {busy ? "…" : "Desbloquear"}
          </button>
        </form>
      )}
      {msg && <p className={`mt-1 text-xs font-semibold ${msg.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </div>
  );
}

// Aviso para iniciar sesión: claro y con un solo botón grande
function LoginPrompt({ reason, type, onClose }) {
  const title = reason === "duelo" ? "Te invitaron a un duelo" : reason === "jugar" ? "Iniciá sesión para jugar" : reason === "comprar" ? "Iniciá sesión para comprar" : "Iniciá sesión para verlo";
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-sm rounded-3xl bg-card p-6 text-center shadow-2xl ring-1 ring-line" onClick={(e) => e.stopPropagation()}>
        <div className="text-5xl">{type === "GAME" ? "🎮" : "✨"}</div>
        <h2 className="mt-3 text-2xl font-extrabold">{title}</h2>
        <p className="mt-2 text-sm text-muted">
          {reason === "duelo"
            ? "Entrá con tu cuenta de Google y vas directo a la partida. No hace falta comprar el juego."
            : "Entrás con tu cuenta de Google en un toque. Después volvés acá mismo."}
        </p>
        <button
          onClick={() => {
            const u = new URL(window.location.href);
            // Si venía de una invitación a un duelo, vuelve directo a la partida
            const next = u.searchParams.get("next") || "";
            u.searchParams.delete("login");
            u.searchParams.delete("next");
            signIn("google", { callbackUrl: /^\/jugar\/[A-Za-z0-9]+\?duel=[A-Z0-9]{4}$/.test(next) ? next : u.toString() });
          }}
          className="mt-5 flex w-full items-center justify-center gap-3 rounded-2xl bg-white px-4 py-3.5 text-base font-bold text-zinc-900 shadow ring-1 ring-zinc-300 hover:bg-zinc-50"
        >
          <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          Continuar con Google
        </button>
        <button
          onClick={() => {
            const u = new URL(window.location.href);
            const next = u.searchParams.get("next") || "";
            u.searchParams.delete("login");
            u.searchParams.delete("next");
            const cb = /^\/jugar\/[A-Za-z0-9]+\?duel=[A-Z0-9]{4}$/.test(next) ? next : u.pathname + u.search;
            window.location.assign(`/auth/signin?callbackUrl=${encodeURIComponent(cb)}`);
          }}
          className="mt-3 block w-full text-sm font-semibold text-orange-600 hover:underline dark:text-orange-400"
        >
          ✉️ Entrar con mi mail
        </button>
        <button onClick={onClose} className="mt-2 text-sm text-muted hover:text-fg">Ahora no</button>
      </div>
    </div>
  );
}

// Botón para volver a elegir: fijo arriba al bajar, bien visible. Si vino del marketplace, vuelve atrás
// (mantiene filtros y donde estaba); si entró por un link compartido, va al marketplace de ese tipo.
function BackButton({ type }) {
  const router = useRouter();
  const label = type === "GAME" ? "Ver más juegos" : ["EBOOK", "KIDS_BOOK", "PDF_COURSE"].includes(type) ? "Ver más libros" : "Ver más contenido";
  const href = type && type !== "TICKET" ? `/marketplace?type=${type}` : "/marketplace";
  function go(e) {
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === window.location.origin && ref.pathname === "/marketplace" && window.history.length > 1) {
        e.preventDefault();
        router.back();
      }
    } catch {}
  }
  return (
    <div className="sticky top-[84px] z-30 -mt-2">
      <Link
        href={href}
        onClick={go}
        className="inline-flex items-center gap-2 rounded-full bg-orange-500 px-4 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-orange-500/30 ring-2 ring-white/70 hover:bg-orange-600 dark:ring-black/30"
      >
        <span className="text-lg leading-none">←</span>
        {label}
      </Link>
    </div>
  );
}

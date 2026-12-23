"use client";
// /mis-compras → lo que compré: estado del pago, tickets recibidos y descarga.
// Si hay pagos pendientes, le pregunta a Mercado Pago (sirve aunque no haya vuelto desde MP).
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import ProductCover from "@/components/products/ProductCover";
import { formatARS } from "@/lib/commerce";
import RateBox from "@/components/products/RateBox";

function fmtDate(d) {
  try {
    return new Date(d).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

const STATUS = {
  approved: { text: "Pagado", cls: "bg-emerald-500/20 text-emerald-800 dark:text-emerald-200" },
  pending: { text: "Esperando el pago", cls: "bg-amber-400/20 text-amber-800 dark:text-amber-200" },
  gift: { text: "🎁 Regalo de Riftea", cls: "bg-violet-500/20 text-violet-800 dark:text-violet-200" },
};

export default function MisComprasPage() {
  const { status, data: sess } = useSession();
  const isSuper = String(sess?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const [items, setItems] = useState(null);
  const [removing, setRemoving] = useState(null);
  async function removeOrder(p) {
    if (!window.confirm("¿Quitar este pedido? No se cobra nada. Si querés comprarlo después, lo comprás de nuevo.")) return;
    setRemoving(p.id);
    const r = await fetch(`/api/me/purchases/${p.id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    setRemoving(null);
    if (r.ok) setItems((list) => (list || []).filter((x) => x.id !== p.id));
    else window.alert(j.error || "No se pudo quitar");
  }
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");
  const [downloading, setDownloading] = useState({});
  const [rateKey, setRateKey] = useState(0); // recargar calificaciones después de descargar
  const checkingRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/me/purchases", { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudieron cargar tus compras");
      setItems(j.items || []);
      setError("");
      return j.items || [];
    } catch (e) {
      setError(e.message);
      return [];
    }
  }, []);

  const reconcile = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    try {
      const res = await fetch("/api/me/purchases/reconcile", { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.approved > 0) {
        setBanner(`🎉 ¡Pago acreditado! Ya podés descargar tu compra y usar tus tickets.`);
        await load();
      }
    } finally {
      checkingRef.current = false;
    }
  }, [load]);

  useEffect(() => {
    if (status !== "authenticated") return;
    (async () => {
      const list = await load();
      if (list.some((p) => p.status === "pending")) await reconcile();
    })();
  }, [status, load, reconcile]);

  // Mientras haya algo pendiente: revisar cada 6 s y al volver a la pestaña
  const hasPending = (items || []).some((p) => p.status === "pending");
  useEffect(() => {
    if (!hasPending) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") reconcile();
    }, 6000);
    const onFocus = () => reconcile();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [hasPending, reconcile]);

  async function download(p, productId) {
    const key = `${p.id}:${productId}`;
    setDownloading((m) => ({ ...m, [key]: true }));
    try {
      const res = await fetch(`/api/me/purchases/${p.id}/delivery?productId=${encodeURIComponent(productId)}`, { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo generar la descarga");
      // noopener: la página de afuera (Mega, Drive…) no puede tocar la pestaña de Riftea
      if (j?.delivery?.mainUrl) window.open(j.delivery.mainUrl, "_blank", "noopener,noreferrer");
      if (j?.delivery?.bonusUrl) window.open(j.delivery.bonusUrl, "_blank", "noopener,noreferrer");
    } catch (e) {
      alert(e.message);
    } finally {
      setDownloading((m) => ({ ...m, [key]: false }));
    }
  }

  if (status === "loading") return <div className="min-h-screen pt-24 text-center text-muted">Cargando…</div>;
  if (status !== "authenticated") {
    return (
      <div className="min-h-screen pt-24 text-center text-fg space-y-4">
        <p>Entrá para ver tus compras.</p>
        <button onClick={() => signIn(undefined, { callbackUrl: "/mis-compras" })} className="px-5 py-2 rounded-xl bg-emerald-600 font-semibold">
          Entrar con Google
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-app app-glow pt-24 pb-16 text-fg">
      <div className="max-w-3xl mx-auto px-4 space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-extrabold">Mis compras</h1>
          <Link href="/marketplace" className="text-sm text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 dark:hover:text-emerald-200">Seguir comprando →</Link>
        </div>

        {isSuper && (
          <div className="rounded-xl border border-violet-400/40 bg-violet-500/10 px-4 py-3 text-sm text-fg">
            🔑 <b>Superadmin:</b> podés ver cualquier contenido sin comprarlo. Entrá a su página en el{" "}
            <Link href="/marketplace" className="font-semibold underline">Marketplace</Link> (o en la tienda del creador) y tocá{" "}
            <b>“Ver el contenido”</b>.
          </div>
        )}

        {banner && (
          <div className="rounded-xl p-4 font-semibold bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 border border-emerald-400/40">
            {banner} <Link href="/mis-tickets" className="underline font-normal ml-1">Ver mis tickets</Link>
          </div>
        )}
        {error && <div className="rounded-xl p-3 bg-red-500/20 text-red-900 dark:text-red-100">{error}</div>}
        {items === null && !error && <p className="text-muted">Cargando tus compras…</p>}
        {items && items.length === 0 && <p className="text-muted">Todavía no compraste nada.</p>}

        <div className="space-y-3">
          {(items || []).map((p) => {
            const st = p.gift ? STATUS.gift : STATUS[p.status] || STATUS.pending;
            return (
              <div key={p.id} className="rounded-2xl border border-line bg-card p-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted">{fmtDate(p.createdAt)}{p.gift ? "" : ` · ${formatARS(p.amountCents)}`}</span>
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${st.cls}`}>{st.text}</span>
                  {p.tickets > 0 && (
                    <span className="px-2 py-0.5 rounded-full font-semibold bg-amber-400/20 text-amber-800 dark:text-amber-200">
                      🎟 {p.tickets} {p.tickets === 1 ? "ticket" : "tickets"}
                    </span>
                  )}
                </div>
                {p.status === "pending" && p.payUrl ? (
                  <Link href={p.payUrl} className="block rounded-xl bg-orange-500 px-4 py-2.5 text-center text-sm font-bold text-white hover:bg-orange-600">
                    💸 Ver datos para transferir
                  </Link>
                ) : p.status === "pending" ? (
                  <p className="text-xs text-muted">Si ya pagaste, en unos segundos se actualiza solo.</p>
                ) : null}
                {p.status === "pending" && p.canRemove && (
                  <button
                    onClick={() => removeOrder(p)}
                    disabled={removing === p.id}
                    className="text-xs font-semibold text-muted underline-offset-2 hover:text-red-600 hover:underline disabled:opacity-50"
                  >
                    {removing === p.id ? "Quitando…" : "🗑 No lo voy a pagar, quitar pedido"}
                  </button>
                )}
                {p.lines.map((l) => {
                  const key = `${p.id}:${l.product.id}`;
                  return (
                    <div key={key} className="flex items-center gap-4">
                      <div className="w-16 shrink-0">
                        <ProductCover product={l.product} showBadge={false} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold leading-snug">{l.product.title}</div>
                        {l.quantity > 1 && <div className="text-xs text-muted">{l.quantity} unidades</div>}
                        {p.status === "approved" && l.product.hasFile && (
                          <RateBox productId={l.product.id} compact refreshKey={rateKey} />
                        )}
                      </div>
                      {p.status === "approved" && l.product.hasFile ? (
                        <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                        {l.product.playable && (
                          <Link
                            href={`/jugar/${l.product.id}?from=/mis-compras`}
                            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm text-center"
                          >
                            🎮 Jugar
                          </Link>
                        )}
                        {l.product.readable && (
                          <Link
                            href={`/leer/${l.product.id}?from=/mis-compras`}
                            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm text-center"
                          >
                            📖 Leer
                          </Link>
                        )}
                        <button
                          onClick={() => download(p, l.product.id).finally(() => setRateKey((k) => k + 1))}
                          disabled={!!downloading[key]}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-semibold text-sm disabled:opacity-50"
                        >
                          {downloading[key] ? "Generando…" : l.product.isLink ? "🔗 Abrir link" : "⬇ Descargar"}
                        </button>
                        </div>
                      ) : p.status === "approved" ? (
                        <span className="text-xs text-subtle">Sin archivo</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

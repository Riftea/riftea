"use client";
// Revisión de contenido digital: aprobar o rechazar (con motivo). Se ve en Publicaciones pendientes.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ProductCover from "@/components/products/ProductCover";
import { formatARS } from "@/lib/commerce";
import { typeInfo, categoryLabel } from "@/lib/product-catalog";

export default function ProductModeration({ status = "PENDING", onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null); // id
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const res = await fetch(`/api/admin/products/moderation?status=${status}`, { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo cargar");
      setItems(j.items || []);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(id, action) {
    setBusyId(id);
    setErr("");
    try {
      const res = await fetch("/api/admin/products/moderation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, reason: action === "reject" ? reason : undefined }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo guardar");
      setRejecting(null);
      setReason("");
      setItems((prev) => prev.filter((x) => x.id !== id));
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <div className="p-10 text-center text-muted">Cargando…</div>;

  return (
    <div className="space-y-3">
      {err && <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300 text-sm">{err}</div>}
      {items.length === 0 ? (
        <div className="p-10 text-center text-muted">No hay contenido {status === "PENDING" ? "pendiente" : status === "APPROVED" ? "aprobado" : "rechazado"}.</div>
      ) : (
        items.map((p) => {
          const previews = Array.isArray(p.previews) ? p.previews : [];
          return (
            <div key={p.id} className="rounded-xl border border-line bg-card p-4 flex flex-col sm:flex-row gap-4">
              <Link href={`/marketplace/${p.id}`} className="w-24 shrink-0 self-start">
                <ProductCover product={p} showBadge={false} />
              </Link>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{p.title}</h3>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-hover">{typeInfo(p.type).label}</span>
                  {p.category && <span className="text-xs px-2 py-0.5 rounded-full bg-hover">{categoryLabel(p.category)}</span>}
                  <span className="text-xs px-2 py-0.5 rounded-full bg-hover">{p.isPrivate ? "🔗 Oculto" : "🌎 Público"}</span>
                </div>
                <div className="text-sm text-muted">
                  {formatARS(p.priceCents)} · {p.seller?.name || "Vendedor"} · {new Date(p.updatedAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
                </div>
                {p.description && <p className="text-sm text-fg/85 line-clamp-3 whitespace-pre-line">{p.description}</p>}
                {previews.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-1">
                    {previews.slice(0, 12).map((pv) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={pv.url} src={pv.url} alt="" className="h-16 w-12 shrink-0 rounded object-cover ring-1 ring-line" />
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-3 pt-1 text-sm">
                  {p.fileUrl && (
                    <a href={p.fileUrl} className="font-medium text-orange-600 dark:text-orange-400 hover:underline">
                      ⬇ Revisar archivo
                    </a>
                  )}
                  {p.externalUrl && (
                    <a href={p.externalUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-orange-600 dark:text-orange-400 hover:underline break-all">
                      🔗 Revisar link ({new URL(p.externalUrl).hostname})
                    </a>
                  )}
                  {p.bonusUrl && (
                    <a href={p.bonusUrl} className="font-medium text-orange-600 dark:text-orange-400 hover:underline">
                      ⬇ Revisar bonus
                    </a>
                  )}
                </div>
                {p.listingStatus === "REJECTED" && p.listingReason && (
                  <div className="text-xs text-red-700 dark:text-red-300">Motivo: {p.listingReason}</div>
                )}

                {rejecting === p.id && (
                  <div className="pt-2 space-y-2">
                    <textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      rows={2}
                      maxLength={500}
                      autoFocus
                      placeholder="Motivo del rechazo (lo ve el vendedor)"
                      className="w-full rounded-lg border border-line bg-app px-3 py-2 text-sm placeholder:text-subtle"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => act(p.id, "reject")}
                        disabled={busyId === p.id || !reason.trim()}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle"
                      >
                        Rechazar
                      </button>
                      <button onClick={() => setRejecting(null)} className="px-3 py-1.5 rounded-lg border border-line text-sm hover:bg-hover">
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {status !== "APPROVED" && rejecting !== p.id && (
                <div className="flex sm:flex-col gap-2 shrink-0">
                  <button
                    onClick={() => act(p.id, "approve")}
                    disabled={busyId === p.id}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
                  >
                    ✓ Aprobar
                  </button>
                  {status === "PENDING" && (
                    <button
                      onClick={() => {
                        setRejecting(p.id);
                        setReason("");
                      }}
                      className="px-4 py-2 rounded-lg border border-line hover:bg-hover text-sm font-semibold"
                    >
                      Rechazar
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

"use client";
// Revisión de contenido digital: aprobar, aprobar sin listar o rechazar (con motivo).
// Se ve en Publicaciones pendientes → Contenido digital.
import { useCallback, useEffect, useState } from "react";
import ProductCover from "@/components/products/ProductCover";
import { formatARS } from "@/lib/commerce";
import { typeInfo, categoryLabel } from "@/lib/product-catalog";
import { ModerationCard, DecisionModal, Badge, ReasonNote } from "@/components/admin/ModerationUI";

const EMPTY = {
  PENDING: "No hay contenido esperando revisión. 🎉",
  APPROVED: "No hay contenido aprobado y listado.",
  UNLISTED: "No hay contenido aprobado sin listar.",
  REJECTED: "No hay contenido rechazado.",
  BLOCKED: "No hay contenido bloqueado.",
};

export default function ProductModeration({ status = "PENDING", onChanged, isSuper = false }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [modal, setModal] = useState(null); // { mode, item }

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

  async function act(id, action, reason) {
    setBusyId(id);
    setErr("");
    try {
      const res = await fetch("/api/admin/products/moderation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, reason }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo guardar");
      setItems((prev) => prev.filter((x) => x.id !== id));
      onChanged?.();
    } finally {
      setBusyId(null);
    }
  }
  const safeAct = (id, action) => act(id, action).catch((e) => setErr(e.message));

  // Superadmin: bloquear / desbloquear (no aparece en ningún lado ni se puede comprar)
  async function setBlocked(p, hidden) {
    const msg = hidden
      ? `¿Bloquear "${p.title}"? No va a aparecer en ningún lado ni se va a poder comprar. Quienes ya lo tienen lo siguen usando.`
      : `¿Desbloquear "${p.title}"?`;
    if (!window.confirm(msg)) return;
    setBusyId(p.id);
    setErr("");
    try {
      const res = await fetch(`/api/admin/products/${p.id}/hide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden }),
      });
      if (!res.ok) throw new Error("No se pudo cambiar");
      if (status === "BLOCKED") setItems((prev) => prev.filter((x) => x.id !== p.id));
      else setItems((prev) => prev.map((x) => (x.id === p.id ? { ...x, blocked: hidden, isActive: !hidden } : x)));
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <div className="p-10 text-center text-muted">Cargando…</div>;

  return (
    <div className="space-y-4">
      {err && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{err}</div>}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-10 text-center text-muted">{EMPTY[status]}</div>
      ) : (
        items.map((p) => {
          const previews = Array.isArray(p.previews) ? p.previews : [];
          const actions = [];
          if (status === "PENDING") {
            actions.push(
              { key: "ok", kind: "approve", label: "✓ Aprobar", onClick: () => safeAct(p.id, "approve"), title: p.isPrivate ? "Queda oculto, como lo eligió el vendedor" : "Aparece en el marketplace" },
              { key: "unl", kind: "unlisted", label: "🔗 Aprobar sin listar", onClick: () => setModal({ mode: "unlisted", item: p }) },
              { key: "no", kind: "reject", label: "✕ Rechazar", onClick: () => setModal({ mode: "reject", item: p }) }
            );
          } else if (status === "APPROVED" && !p.isPrivate) {
            actions.push({ key: "unl", kind: "unlisted", label: "🔗 Quitar del listado", onClick: () => setModal({ mode: "unlisted", item: p }) });
          } else if (status === "UNLISTED") {
            actions.push({ key: "rel", kind: "approve", label: "🌎 Volver a listar", onClick: () => safeAct(p.id, "relist") });
          } else if (status === "REJECTED") {
            actions.push(
              { key: "ok", kind: "approve", label: "✓ Aprobar", onClick: () => safeAct(p.id, "approve") },
              { key: "unl", kind: "unlisted", label: "🔗 Aprobar sin listar", onClick: () => setModal({ mode: "unlisted", item: p }) }
            );
          }
          if (isSuper) {
            actions.push(
              p.blocked
                ? { key: "unblock", kind: "approve", label: "🔓 Desbloquear", onClick: () => setBlocked(p, false) }
                : { key: "block", kind: "danger", label: "⛔ Bloquear", onClick: () => setBlocked(p, true) }
            );
          }

          return (
            <ModerationCard
              key={p.id}
              busy={busyId === p.id}
              href={`/marketplace/${p.id}`}
              media={
                <div className="absolute inset-0 grid place-items-center p-4">
                  <ProductCover product={p} showBadge={false} className="w-28" />
                </div>
              }
              title={p.title}
              subtitle={`${p.seller?.name || "Vendedor"} · ${new Date(p.updatedAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}`}
              badges={
                <>
                  <Badge>{typeInfo(p.type).icon} {typeInfo(p.type).label}</Badge>
                  {p.category && <Badge>{categoryLabel(p.category)}</Badge>}
                  <Badge>🗓 Subido {new Date(p.createdAt).toLocaleDateString("es-AR")}</Badge>
                  {p.blocked && <Badge tone="red">⛔ Bloqueado</Badge>}
                  {p.adminUnlisted ? <Badge tone="amber">🔗 Sin listar (moderación)</Badge> : p.isPrivate ? <Badge tone="sky">🔗 Oculto por el vendedor</Badge> : <Badge tone="green">🌎 Público</Badge>}
                </>
              }
              facts={[
                { label: "Precio", value: formatARS(p.priceCents) },
                { label: "Edad", value: p.ageRange || "⚠️ Sin clasificar" },
              ]}
              description={p.description}
              links={
                <>
                  {previews.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                      {previews.slice(0, 12).map((pv) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={pv.url} src={pv.url} alt="" className="h-16 w-12 shrink-0 rounded object-cover ring-1 ring-line" />
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-3 text-sm">
                    {p.fileUrl && <a href={p.fileUrl} className="font-semibold text-orange-600 hover:underline dark:text-orange-400">⬇ Descargar archivo</a>}
                    {p.externalUrl && (
                      <a href={p.externalUrl} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-orange-600 hover:underline dark:text-orange-400">
                        🔗 Revisar link ({(() => { try { return new URL(p.externalUrl).hostname; } catch { return "link"; } })()})
                      </a>
                    )}
                    {p.bonusUrl && <a href={p.bonusUrl} className="font-semibold text-orange-600 hover:underline dark:text-orange-400">⬇ Descargar bonus</a>}
                  </div>
                </>
              }
              note={
                p.listingStatus === "REJECTED" ? (
                  <ReasonNote tone="red" label="Motivo del rechazo" text={p.listingReason} />
                ) : p.adminUnlisted ? (
                  <ReasonNote label="Motivo" text={p.listingReason} />
                ) : null
              }
              actions={actions}
            />
          );
        })
      )}

      <DecisionModal
        open={!!modal}
        mode={modal?.mode}
        itemTitle={modal?.item?.title}
        kindLabel="publicación"
        onClose={() => setModal(null)}
        onSubmit={(reason) => act(modal.item.id, modal.mode === "reject" ? "reject" : "approve_unlisted", reason)}
      />
    </div>
  );
}

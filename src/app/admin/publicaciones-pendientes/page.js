"use client";
// Moderación de publicaciones (sorteos y contenido digital).
// Decisiones: Aprobar · Aprobar sin listar (solo con link/QR, el creador no puede listarlo) · Rechazar.
import { useCallback, useEffect, useState, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import ProductModeration from "@/components/admin/ProductModeration";
import FitImage from "@/components/ui/FitImage";
import { ModerationCard, DecisionModal, Badge, ReasonNote } from "@/components/admin/ModerationUI";
import { isAdminUnlisted, unlistedNote } from "@/lib/listing-lock";

const cx = (...xs) => xs.filter(Boolean).join(" ");

const TABS = [
  { key: "PENDING", label: "Pendientes", icon: "⏳" },
  { key: "APPROVED", label: "Aprobadas", icon: "✓" },
  { key: "UNLISTED", label: "Sin listar", icon: "🔗" },
  { key: "REJECTED", label: "Rechazadas", icon: "✕" },
];

const EMPTY = {
  PENDING: "No hay sorteos esperando revisión. 🎉",
  APPROVED: "No hay sorteos aprobados y listados.",
  UNLISTED: "No hay sorteos aprobados sin listar.",
  REJECTED: "No hay sorteos rechazados.",
};

const money = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;
const fmtDate = (d) => {
  if (!d) return "—";
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? "—" : dt.toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
};

function Spinner({ text }) {
  return (
    <div className="grid min-h-screen place-items-center bg-app text-fg">
      <div className="text-center">
        <div className="mx-auto mb-4 h-14 w-14 animate-spin rounded-full border-4 border-orange-500 border-t-transparent" />
        <div>{text}</div>
      </div>
    </div>
  );
}

function ModerationContent() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const sp = useSearchParams();

  const tabParam = (sp.get("tab") || "PENDING").toUpperCase();
  const [tab, setTab] = useState(TABS.some((t) => t.key === tabParam) || tabParam === "BLOCKED" ? tabParam : "PENDING");
  const [kind, setKind] = useState(sp.get("kind") === "products" ? "products" : "raffles");

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [modal, setModal] = useState(null); // { mode: "unlisted"|"reject", item }
  const [pending, setPending] = useState({ raffles: 0, products: 0 });

  const role = String(session?.user?.role || "").toUpperCase();
  const isAdmin = role === "ADMIN" || role === "SUPERADMIN";
  const isSuperAdmin = role === "SUPERADMIN";

  const setQuery = (k, v) => {
    const u = new URL(window.location.href);
    u.searchParams.set(k, v);
    router.replace(u.toString());
  };

  const loadPending = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/pending-count", { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (r.ok) setPending({ raffles: j.raffles || 0, products: j.products || 0 });
    } catch {}
  }, []);

  useEffect(() => {
    if (isAdmin) loadPending();
  }, [isAdmin, loadPending, refreshKey]);

  useEffect(() => {
    if (!isAdmin || kind !== "raffles") return;
    let alive = true;
    (async () => {
      setLoading(true);
      setErr("");
      try {
        const url = new URL("/api/raffles", window.location.origin);
        url.searchParams.set("moderation", "1");
        url.searchParams.set("listingStatus", tab);
        url.searchParams.set("limit", "20");
        url.searchParams.set("page", String(page));
        // Pendientes: el más viejo primero (se atiende por orden de llegada)
        url.searchParams.set("order", tab === "PENDING" ? "asc" : "desc");
        const res = await fetch(url.toString(), { credentials: "include", cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Error al cargar");
        if (!alive) return;
        setRows(Array.isArray(data?.raffles) ? data.raffles : []);
        setTotalPages(data?.pagination?.totalPages || 1);
      } catch (e) {
        if (alive) setErr(e.message || "Error al cargar la lista");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [isAdmin, kind, tab, page, refreshKey]);

  async function moderate(id, action, reason) {
    setBusyId(id);
    setErr("");
    try {
      const res = await fetch("/api/raffles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id, action, ...(reason ? { reason } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "No se pudo guardar");
      setRows((prev) => prev.filter((r) => r.id !== id));
      setRefreshKey((k) => k + 1);
    } finally {
      setBusyId(null);
    }
  }
  const safeModerate = (id, action) => moderate(id, action).catch((e) => setErr(e.message));

  async function removeRaffle(r) {
    if (!isSuperAdmin) return;
    if (!confirm(`Vas a eliminar definitivamente el sorteo:\n\n• ${r.title}\n\nNo se puede deshacer. ¿Confirmás?`)) return;
    setBusyId(r.id);
    try {
      const res = await fetch(`/api/raffles?id=${encodeURIComponent(r.id)}`, { method: "DELETE", credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "No se pudo eliminar");
      setRows((prev) => prev.filter((x) => x.id !== r.id));
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function copyLink(id) {
    try {
      await navigator.clipboard.writeText(new URL(`/sorteo/${id}`, window.location.origin).toString());
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setErr("No se pudo copiar el link");
    }
  }

  if (status === "loading") return <Spinner text="Verificando permisos…" />;
  if (!isAdmin) {
    return (
      <div className="grid min-h-screen place-items-center bg-app text-fg">
        <div className="max-w-md rounded-xl border border-line p-6 text-center">
          <h1 className="mb-2 text-xl font-semibold">403 • Acceso restringido</h1>
          <p>Necesitás permisos de <b>admin</b> para ver publicaciones.</p>
        </div>
      </div>
    );
  }

  function raffleActions(r) {
    const a = [];
    if (tab === "PENDING") {
      a.push(
        { key: "ok", kind: "approve", label: "✓ Aprobar", onClick: () => safeModerate(r.id, "approve_listing"), title: r.isPrivate ? "Queda no listado, como lo eligió el organizador" : "Aparece en Sorteos y en el inicio" },
        { key: "unl", kind: "unlisted", label: "🔗 Aprobar sin listar", onClick: () => setModal({ mode: "unlisted", item: r }) },
        { key: "no", kind: "reject", label: "✕ Rechazar", onClick: () => setModal({ mode: "reject", item: r }) }
      );
    } else if (tab === "APPROVED" && !r.isPrivate) {
      a.push({ key: "unl", kind: "unlisted", label: "🔗 Quitar del listado", onClick: () => setModal({ mode: "unlisted", item: r }) });
    } else if (tab === "UNLISTED") {
      a.push({ key: "rel", kind: "approve", label: "🌎 Volver a listar", onClick: () => safeModerate(r.id, "relist") });
    } else if (tab === "REJECTED" && isSuperAdmin) {
      a.push(
        { key: "ok", kind: "approve", label: "✓ Aprobar", onClick: () => safeModerate(r.id, "approve_listing") },
        { key: "unl", kind: "unlisted", label: "🔗 Aprobar sin listar", onClick: () => setModal({ mode: "unlisted", item: r }) }
      );
    }
    a.push({ key: "copy", kind: "ghost", label: copiedId === r.id ? "¡Copiado!" : "Copiar link", onClick: () => copyLink(r.id) });
    if (isSuperAdmin && (tab === "PENDING" || tab === "REJECTED")) {
      a.push({ key: "del", kind: "danger", label: "Eliminar", onClick: () => removeRaffle(r) });
    }
    return a;
  }

  const kindPending = kind === "raffles" ? pending.raffles : pending.products;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
        <header>
          <h1 className="text-2xl font-bold">Moderación</h1>
          <p className="text-muted">Lo que se lista tiene que sumarle calidad a Riftea. Si está bien pero no da para la vidriera, aprobalo sin listar.</p>
        </header>

        {/* Guía rápida de las 3 decisiones */}
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            ["bg-emerald-500/10 ring-emerald-400/40", "✓ Aprobar", "Se publica y aparece en los listados."],
            ["bg-amber-500/10 ring-amber-400/40", "🔗 Aprobar sin listar", "Funciona con link o QR, pero no aparece en Sorteos ni en el marketplace. Para cosas usadas o de calidad media."],
            ["bg-red-500/10 ring-red-400/40", "✕ Rechazar", "No se publica. El creador ve el motivo y puede corregir."],
          ].map(([cls, t, d]) => (
            <div key={t} className={cx("rounded-xl px-3 py-2 ring-1", cls)}>
              <div className="text-sm font-bold">{t}</div>
              <div className="text-xs text-muted">{d}</div>
            </div>
          ))}
        </div>

        {/* Qué revisar */}
        <div className="inline-flex rounded-xl bg-card p-1 ring-1 ring-line">
          {[
            ["raffles", "🎁 Sorteos", pending.raffles],
            ["products", "📚 Contenido digital", pending.products],
          ].map(([k, label, n]) => (
            <button
              key={k}
              onClick={() => {
                setKind(k);
                setPage(1);
                if (k === "raffles" && tab === "BLOCKED") setTab("PENDING");
                setQuery("kind", k);
              }}
              className={cx(
                "flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors",
                kind === k ? "bg-orange-500 text-white shadow-sm" : "text-muted hover:text-fg"
              )}
            >
              {label}
              {n > 0 && <span className={cx("rounded-full px-1.5 text-[11px]", kind === k ? "bg-white/25" : "bg-orange-500 text-white")}>{n}</span>}
            </button>
          ))}
        </div>

        {/* Estados */}
        <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-line">
          {[...TABS, ...(kind === "products" && isSuperAdmin ? [{ key: "BLOCKED", label: "Bloqueados", icon: "⛔" }] : [])].map((t) => (
            <button
              key={t.key}
              onClick={() => {
                setTab(t.key);
                setPage(1);
                setQuery("tab", t.key);
              }}
              className={cx(
                "-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2 text-sm font-semibold transition-colors",
                tab === t.key ? "border-orange-500 text-fg" : "border-transparent text-muted hover:text-fg"
              )}
            >
              <span>{t.icon}</span> {t.label}
              {t.key === "PENDING" && kindPending > 0 && <span className="rounded-full bg-orange-500 px-1.5 text-[11px] text-white">{kindPending}</span>}
            </button>
          ))}
        </div>

        {kind === "products" ? (
          <ProductModeration status={tab} isSuper={isSuperAdmin} onChanged={() => setRefreshKey((k) => k + 1)} />
        ) : (
          <>
            {err && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{err}</div>}
            {loading ? (
              <div className="p-10 text-center text-muted">Cargando…</div>
            ) : rows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-10 text-center text-muted">{EMPTY[tab]}</div>
            ) : (
              <div className="space-y-4">
                {rows.map((r) => {
                  const adminUnlisted = isAdminUnlisted(r);
                  return (
                    <ModerationCard
                      key={r.id}
                      busy={busyId === r.id}
                      href={`/sorteo/${r.id}`}
                      media={
                        r.imageUrl ? (
                          <FitImage src={r.imageUrl} alt={r.title} />
                        ) : (
                          <div className="absolute inset-0 grid place-items-center text-4xl">🎁</div>
                        )
                      }
                      title={r.title}
                      subtitle={`${r.owner?.name || "Organizador"}${r.owner?.email ? ` · ${r.owner.email}` : ""} · creado ${fmtDate(r.createdAt)}`}
                      badges={
                        <>
                          {r.prizeCategory && <Badge>{r.prizeCategory}</Badge>}
                          {adminUnlisted ? (
                            <Badge tone="amber">🔗 Sin listar (moderación)</Badge>
                          ) : r.isPrivate ? (
                            <Badge tone="sky">🔗 No listado por el organizador</Badge>
                          ) : (
                            <Badge tone="green">🌎 Listado</Badge>
                          )}
                          {r.freeShipping && <Badge>Envío gratis</Badge>}
                        </>
                      }
                      facts={[
                        { label: "Premio", value: money(r.prizeValue) },
                        { label: "Tickets", value: r.maxParticipants ?? "—" },
                        { label: "Participan", value: r.stats?.totalParticipations ?? 0 },
                        { label: "Termina", value: fmtDate(r.endsAt) },
                      ]}
                      description={r.description}
                      note={
                        r.listingStatus === "REJECTED" ? (
                          <ReasonNote tone="red" label="Motivo del rechazo" text={r.listingReason} />
                        ) : adminUnlisted ? (
                          <ReasonNote label="Motivo" text={unlistedNote(r.listingReason) || "Sin detalle"} />
                        ) : null
                      }
                      actions={raffleActions(r)}
                    />
                  );
                })}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2">
                <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1 || loading} className="rounded-xl border border-line bg-card px-3 py-2 disabled:opacity-50">
                  Anterior
                </button>
                <span className="text-sm text-muted">Página {page} / {totalPages}</span>
                <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages || loading} className="rounded-xl border border-line bg-card px-3 py-2 disabled:opacity-50">
                  Siguiente
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <DecisionModal
        open={!!modal}
        mode={modal?.mode}
        itemTitle={modal?.item?.title}
        kindLabel="publicación"
        onClose={() => setModal(null)}
        onSubmit={(reason) => moderate(modal.item.id, modal.mode === "reject" ? "reject_listing" : "approve_unlisted", reason)}
      />
    </div>
  );
}

export default function ModerationPage() {
  return (
    <Suspense fallback={<Spinner text="Cargando…" />}>
      <ModerationContent />
    </Suspense>
  );
}

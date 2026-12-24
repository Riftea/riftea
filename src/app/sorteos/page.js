// src/app/sorteos/page.js
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useHiddenView } from "@/lib/hidden-view";
import FitImage from "@/components/ui/FitImage";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const PER_PAGE = 12;

const STATUS_ES = {
  DRAFT: "Borrador",
  PUBLISHED: "Publicado",
  ACTIVE: "Activo",
  READY_TO_DRAW: "Por sortear",
  FINISHED: "Finalizado",
  COMPLETED: "Sorteado",
  CANCELLED: "Cancelado",
};

/* ===================== Helpers ===================== */

function isHttpUrl(u) {
  try {
    const s = String(u || "").trim();
    if (!s) return false;
    if (s.startsWith("/")) return true; // rutas locales (/uploads/..)
    const url = new URL(s);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isDataUrl(u) {
  return typeof u === "string" && u.trim().startsWith("data:");
}

/** Imagen segura usando next/image (sin need de domains). */
function SafeImage({
  src,
  alt,
  className,
  fallback = "/file.svg",
  fill = false,
  width,
  height,
  sizes = "100vw",
}) {
  const ok = isHttpUrl(src) || isDataUrl(src) || String(src || "").startsWith("/");
  const finalSrc = ok ? src : fallback;
  const passthroughLoader = ({ src }) => src;

  if (fill) {
    return (
      <Image
        alt={alt || "Imagen"}
        className={className}
        src={finalSrc}
        loader={passthroughLoader}
        unoptimized
        fill
        sizes={sizes}
      />
    );
  }

  return (
    <Image
      alt={alt || "Imagen"}
      className={className}
      src={finalSrc}
      loader={passthroughLoader}
      unoptimized
      width={width ?? 400}
      height={height ?? 300}
    />
  );
}

/** Barra de progreso finita y sutil (solo para en curso) */
function SlimBar({ current = 0, target = 1 }) {
  const pct = Math.max(0, Math.min(100, Math.round((current / target) * 100) || 0));
  return (
    <div className="mt-2 h-1.5 rounded-full bg-card overflow-hidden">
      <div
        className="h-full bg-gradient-to-r from-indigo-400 to-purple-400"
        style={{ width: `${pct}%` }}
        aria-label={`Progreso ${pct}%`}
      />
    </div>
  );
}

/* ===================== Página ===================== */

export default function SorteosPublicosPage() {
  const router = useRouter();
  const { showHidden } = useHiddenView();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [q, setQ] = useState("");
  // showMode: "all" | "available" | "finalized" | "favorites"
  const [showMode, setShowMode] = useState("available"); // por defecto los disponibles
  const [helpOpen, setHelpOpen] = useState(false);
  // sortKey: createdAt_desc / createdAt_asc / participants_desc / participants_asc / timeLeft_asc / timeLeft_desc
  const [sortKey, setSortKey] = useState("createdAt_desc");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);

  const [favorites, setFavorites] = useState([]);
  const [selectedTicketId, setSelectedTicketId] = useState(null);

  // UI sutil: buscador y filtros en popovers
  const [showSearch, setShowSearch] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const filtersRef = useRef(null);

  // Cerrar panel de filtros al clickear afuera
  useEffect(() => {
    function onDocClick(e) {
      if (!filtersRef.current) return;
      if (!filtersRef.current.contains(e.target)) setShowFilters(false);
    }
    if (showFilters) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [showFilters]);

  // Lee ?selectTicket de la URL (si venimos desde Mis tickets) — solo una vez
  useEffect(() => {
    const tid = searchParams.get("selectTicket");
    if (tid) setSelectedTicketId(tid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ✅ sincroniza ?filter= (o ?show=) con estado
  useEffect(() => {
    const raw =
      (searchParams.get("filter") || searchParams.get("show") || "").trim().toLowerCase();
    const valid = ["all", "available", "finalized", "favorites"];
    if (valid.includes(raw)) {
      setShowMode(raw);
    } else {
      setShowMode("available");
    }
    setPage(1);
  }, [searchParams]);

  // Favoritos
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("favRaffles") || "[]");
      setFavorites(Array.isArray(stored) ? stored : []);
    } catch {
      setFavorites([]);
    }
  }, []);

  const toggleFav = (id) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem("favRaffles", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Carga desde el backend (paginado por servidor)
  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [field, dir] = sortKey.split("_");
      const serverSortBy = field === "timeLeft" ? "createdAt" : field;
      const order = dir;

      const params = new URLSearchParams({
        q,
        sortBy: serverSortBy,
        order,
        page: String(page),
        perPage: String(PER_PAGE),
        show: showMode === "available" || showMode === "finalized" ? showMode : "all",
      });
      if (showHidden) params.set("ocultos", "1");

      const res = await fetch(`/api/raffles/public?${params}`, {
        cache: "no-store",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);

      let list = Array.isArray(data.items) ? data.items : [];

      if (field === "timeLeft") {
        list = [...list].sort((a, b) => {
          const now = Date.now();
          const aLeft = a?.endsAt ? new Date(a.endsAt).getTime() - now : Number.POSITIVE_INFINITY;
          const bLeft = b?.endsAt ? new Date(b.endsAt).getTime() - now : Number.POSITIVE_INFINITY;
          return dir === "asc" ? aLeft - bLeft : bLeft - aLeft;
        });
      }

      setItems(list);
      setTotal(Number.isFinite(data.total) ? data.total : list.length);
    } catch (err) {
      console.error("Error cargando sorteos públicos:", err);
      setError(err.message || "No se pudieron cargar los sorteos públicos");
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, sortKey, page, showMode, showHidden]);

  // Helpers de estado solicitados
  const isReadyToDraw = (st) => String(st) === "READY_TO_DRAW";
  const isFinalized = (st) => ["FINISHED", "COMPLETED"].includes(String(st));

  // Filtro por estado + favoritos (cliente)
  const filteredItems = useMemo(() => {
    let list = items;

    const query = q.trim().toLowerCase();
    if (query) {
      list = list.filter((it) => {
        const t = (it?.title || "").toLowerCase();
        const d = (it?.description || "").toLowerCase();
        return t.includes(query) || d.includes(query);
      });
    }

    if (showMode === "available") {
      // 🔧 Cambiado: incluir READY_TO_DRAW dentro de "Disponibles"
      list = list.filter((it) =>
        ["ACTIVE", "PUBLISHED", "READY_TO_DRAW"].includes(it?.status),
      );
    } else if (showMode === "finalized") {
      list = list.filter((it) => isFinalized(it?.status));
    }
    if (showMode === "favorites") {
      list = list.filter((it) => favorites.includes(it.id));
    }

    return list;
  }, [items, q, showMode, favorites]);

  // La página ya viene cortada del servidor (12 por página); el total también.
  const totalPages = useMemo(() => Math.max(1, Math.ceil((total || 0) / PER_PAGE)), [total]);
  const pagedItems = filteredItems;

  const timeLeftText = (endsAt) => {
    if (!endsAt) return "Se sortea al completarse";
    const diffMs = new Date(endsAt).getTime() - Date.now();
    if (diffMs <= 0) return "Finalizado";
    const mins = Math.floor(diffMs / 60000);
    if (mins < 60) return `Faltan ${mins} min`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    if (hrs < 24) return `Faltan ${hrs}h ${rem}m`;
    const days = Math.floor(hrs / 24);
    return `Faltan ${days} día(s)`;
  };

  const statusClasses = (status) => {
    switch (status) {
      case "ACTIVE":
        return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
      case "READY_TO_DRAW":
        return "bg-amber-500/15 text-amber-700 dark:text-amber-300";
      case "PUBLISHED":
        return "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300";
      case "FINISHED":
        return "bg-card text-muted";
      case "CANCELLED":
        return "bg-rose-500/15 text-rose-700 dark:text-rose-300";
      case "COMPLETED":
        return "bg-sky-500/15 text-sky-700 dark:text-sky-300";
      default:
        return "bg-card text-muted";
    }
  };

  // URL sync del filtro "Mostrar"
  const handleChangeShowMode = (value) => {
    setPage(1);
    setShowMode(value);

    const params = new URLSearchParams(searchParams.toString());
    params.set("filter", value);
    router.push(`${pathname}?${params.toString()}`);
  };

  // HREF detalle
  const makeDetailHref = (id) =>
    `/sorteo/${id}${selectedTicketId ? `?use=${encodeURIComponent(selectedTicketId)}` : ""}`;

  // Texto y clases del botón principal según estado (pedido "Ver resultados" en gris)
  const getCtaForStatus = (status) => {
    if (isFinalized(status) || isReadyToDraw(status)) {
      return {
        text: "Ver resultados",
        className:
          "mt-auto block w-full text-center px-3 py-2 rounded-lg bg-hover hover:bg-hover text-fg text-sm font-semibold border border-line",
      };
    }
    return {
      text: "Ver sorteo",
      className:
        "mt-auto block w-full text-center px-3 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-sm font-semibold",
    };
  };

  return (
    <div className="min-h-screen bg-app text-fg">
      <div className="max-w-6xl mx-auto px-4 pt-5">
        {/* Título + cómo funciona */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">Sorteos</h1>
          <button type="button" onClick={() => setHelpOpen((v) => !v)} className="inline-flex items-center gap-2 text-sm text-muted hover:text-fg">
            <span className="grid h-6 w-6 place-items-center rounded-full text-xs font-bold border border-current">?</span>
            Cómo funciona
          </button>
        </div>
        {helpOpen && (
          <div className="mt-3 rounded-2xl bg-card p-4 text-sm ring-1 ring-line">
            <ol className="space-y-1.5 list-decimal pl-5">
              <li>Comprá contenido digital y recibís chances de regalo.</li>
              <li>Repartí tus chances en los premios que quieras.</li>
              <li>Cuando un sorteo completa su cupo, se sortea solo con azar público verificable.</li>
            </ol>
          </div>
        )}

        {/* Buscador + filtros */}
        <div className="mt-4 flex items-center gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-2xl bg-card ring-1 ring-line px-4 py-3 focus-within:ring-2 focus-within:ring-lime-400/50">
            <svg className="h-5 w-5 text-subtle shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              placeholder="Buscar sorteos"
              className="flex-1 min-w-0 bg-transparent text-fg placeholder:text-subtle focus:outline-none"
            />
            {q && (
              <button type="button" onClick={() => setQ("")} className="text-xs font-semibold text-muted hover:text-fg px-1">
                Borrar
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-label="Filtros"
            aria-expanded={showFilters}
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ring-1 transition ${showFilters ? "bg-fg text-app ring-fg" : "bg-card text-fg ring-line hover:bg-hover"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="10" cy="17" r="2" />
            </svg>
          </button>
        </div>
        {showFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-card p-3 ring-1 ring-line">
            <span className="text-sm text-muted">Ordenar:</span>
            <select
              value={sortKey}
              onChange={(e) => {
                setPage(1);
                setSortKey(e.target.value);
              }}
              className="rounded-full bg-hover border-0 px-3 py-1.5 text-sm font-semibold text-fg"
            >
              <option value="createdAt_desc">Más nuevos</option>
              <option value="createdAt_asc">Más viejos</option>
              <option value="participants_desc">Más participantes</option>
              <option value="participants_asc">Menos participantes</option>
              <option value="timeLeft_asc">Por cerrar</option>
            </select>
            <button type="button" onClick={() => handleChangeShowMode("all")} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${showMode === "all" ? "bg-fg text-app" : "bg-hover text-fg"}`}>
              Ver todos
            </button>
          </div>
        )}

        {/* Pestañas */}
        <div className="mt-4 grid grid-cols-3 border-b border-line">
          {[
            ["available", "Disponibles"],
            ["favorites", "Favoritos"],
            ["finalized", "Finalizados"],
          ].map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => handleChangeShowMode(v)}
              className={`-mb-px border-b-[3px] pb-3 text-[17px] font-semibold transition ${showMode === v ? "border-lime-400 text-fg" : "border-transparent text-muted hover:text-fg"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">
          {showMode === "finalized" ? "Sorteos que ya tienen ganador." : showMode === "favorites" ? "Los sorteos que marcaste con ☆." : "Cada sorteo se realiza al completar su cupo."}
        </p>
      </div>

      {/* Banner ticket pre-seleccionado */}
      {selectedTicketId && (
        <div className="max-w-6xl mx-auto px-4 pt-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200 text-sm">
            🎫 Elegí un sorteo para usar tu chance{" "}
            <strong>#{String(selectedTicketId).slice(-6)}</strong>. Al entrar, tocá “Participar”.
          </div>
        </div>
      )}

      {/* Contenido */}
      <div className="max-w-6xl mx-auto px-3 sm:px-4 pb-12 pt-4">
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-[3/4] rounded-2xl bg-card ring-1 ring-line animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-6 rounded-2xl border border-rose-500/30 bg-rose-500/15">
            <div className="text-rose-700 dark:text-rose-300 font-semibold mb-1">Error</div>
            <div className="text-rose-800 dark:text-rose-200/80">{error}</div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-6 rounded-2xl border border-line bg-card text-muted text-center">
            {showMode === "favorites" ? "Todavía no marcaste sorteos con ☆." : "Aún no hay sorteos para mostrar."}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {pagedItems.map((r) => {
                const participants = r?._count?.participations ?? r?.stats?.totalParticipations ?? 0;
                const max = r?.maxParticipants ?? r?.stats?.maxParticipants ?? null;
                const st = String(r?.status || "");
                const done = isFinalized(st) || isReadyToDraw(st);
                const pctNum = max ? Math.min(100, (participants / max) * 100) : 0;
                const detailHref = makeDetailHref(r.id);
                const fav = favorites.includes(r.id);
                const verified = r?.owner?.role === "SUPERADMIN" || r?.owner?.verified || r?.owner?.isVerified;

                return (
                  <div key={r.id} className="group flex h-full flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-xl">
                    <Link href={detailHref} aria-label={`Ver sorteo: ${r?.title || "Sorteo"}`} className="relative aspect-[4/3] overflow-hidden bg-white">
                      {r?.imageUrl ? (
                        <FitImage src={r.imageUrl} alt={r.title || "Sorteo"} imgClassName="transition-transform duration-300 group-hover:scale-[1.03]" />
                      ) : (
                        <div className="absolute inset-0 grid place-items-center text-4xl">🎁</div>
                      )}
                      {r?.isPrivate && (
                        <span className="absolute bottom-2 left-2 z-10 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white shadow">🔗 Oculto</span>
                      )}
                      {st === "READY_TO_DRAW" && (
                        <span className="absolute left-2 top-2 z-10 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-900">Sorteándose</span>
                      )}
                    </Link>

                    <div className="flex grow flex-col gap-2 p-3 sm:p-4">
                      <div className="flex items-start gap-2">
                        <Link href={detailHref} className="min-w-0 flex-1">
                          <h3 className="line-clamp-2 text-[15px] font-bold leading-snug sm:text-lg">{r?.title || "Sorteo"}</h3>
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleFav(r.id)}
                          aria-label={fav ? "Quitar de favoritos" : "Marcar como favorito"}
                          className={`-mr-1 shrink-0 text-2xl leading-none ${fav ? "text-orange-500" : "text-muted hover:text-fg"}`}
                        >
                          {fav ? "★" : "☆"}
                        </button>
                      </div>

                      <div className="flex min-w-0 items-center gap-2 text-sm text-muted">
                        {r?.owner?.image ? (
                          <SafeImage src={r.owner.image} alt={r.owner.name || "Organizador"} className="rounded-full object-cover" width={24} height={24} fallback="/avatar-default.png" />
                        ) : (
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-violet-600 text-[11px] font-bold text-white">
                            {(r?.owner?.name || "O").slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span className="truncate">{r?.owner?.name || "Organizador"}</span>
                        {verified ? (
                          <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-sky-500 text-[9px] font-black text-white" title="Verificado">✓</span>
                        ) : null}
                      </div>

                      <div className="mt-auto space-y-2 pt-1">
                        <div className="text-sm text-fg tabular-nums">
                          {done ? (st === "READY_TO_DRAW" ? "Cupo completo" : "Sorteo terminado") : `${participants} de ${max || "∞"} chances`}
                        </div>
                        {!done && (
                          <div className="h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
                            <div className="h-full min-w-[8px] rounded-full bg-lime-400" style={{ width: `${pctNum}%` }} />
                          </div>
                        )}
                        <Link
                          href={detailHref}
                          className={`inline-flex items-center gap-1.5 pt-1 text-base font-extrabold sm:text-lg ${done ? "text-muted hover:text-fg" : "text-lime-600 hover:text-lime-500 dark:text-lime-400"}`}
                        >
                          {done ? "Ver resultado" : "Ver sorteo"} <span aria-hidden>→</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-6 flex items-center justify-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="px-3 py-2 rounded-lg border border-line text-muted disabled:opacity-50"
                  type="button"
                >
                  ← Anterior
                </button>
                <div className="px-3 py-2 text-muted">
                  Página {page} de {totalPages}
                </div>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="px-3 py-2 rounded-lg border border-line text-muted disabled:opacity-50"
                  type="button"
                >
                  Siguiente →
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

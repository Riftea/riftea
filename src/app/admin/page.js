"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/ui/icons";
import { useHiddenView } from "@/lib/hidden-view";
import SortableGrid from "@/components/ui/SortableGrid";

/* ============================================================
   Panel de administración (claro y oscuro)
   ============================================================ */

const role = (x) => String(x || "").toUpperCase();
const pesos = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

// Colores por tarjeta: funcionan en los dos temas
const TONES = {
  orange: { tile: "text-orange-500 bg-orange-500/10 border-orange-500/30", card: "bg-orange-500/[0.06] border-orange-500/25 hover:border-orange-500/50 hover:shadow-orange-500/10", ring: "focus-visible:ring-orange-500/50" },
  violet: { tile: "text-violet-500 bg-violet-500/10 border-violet-500/30", card: "bg-violet-500/[0.06] border-violet-500/25 hover:border-violet-500/50 hover:shadow-violet-500/10", ring: "focus-visible:ring-violet-500/50" },
  emerald: { tile: "text-emerald-500 bg-emerald-500/10 border-emerald-500/30", card: "bg-emerald-500/[0.06] border-emerald-500/25 hover:border-emerald-500/50 hover:shadow-emerald-500/10", ring: "focus-visible:ring-emerald-500/50" },
  cyan: { tile: "text-cyan-500 bg-cyan-500/10 border-cyan-500/30", ring: "focus-visible:ring-cyan-500/50" },
  amber: { tile: "text-amber-500 bg-amber-500/10 border-amber-500/30", ring: "focus-visible:ring-amber-500/50" },
  purple: { tile: "text-fuchsia-500 bg-fuchsia-500/10 border-fuchsia-500/30", ring: "focus-visible:ring-fuchsia-500/50" },
  sky: { tile: "text-sky-500 bg-sky-500/10 border-sky-500/30", ring: "focus-visible:ring-sky-500/50" },
  rose: { tile: "text-rose-500 bg-rose-500/10 border-rose-500/30", ring: "focus-visible:ring-rose-500/50" },
  teal: { tile: "text-teal-500 bg-teal-500/10 border-teal-500/30", ring: "focus-visible:ring-teal-500/50" },
};

function ActionCard({ href, onClick, tone = "orange", icon, title, desc, badge, loading = false, disabled = false }) {
  const t = TONES[tone];
  const base = `group relative flex flex-col items-start text-left rounded-2xl border p-5 sm:p-6 min-h-[148px] transition-all duration-200 outline-none focus-visible:ring-2 ${t.ring} ${
    t.card || "bg-card border-line hover:border-fg/20"
  } hover:-translate-y-0.5 hover:shadow-xl disabled:opacity-60 disabled:pointer-events-none`;
  const inner = (
    <>
      <span className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-4 transition-transform group-hover:scale-105 ${t.tile}`}>
        {loading ? (
          <span className="w-5 h-5 rounded-full border-2 border-current border-t-transparent animate-spin" />
        ) : (
          <Icon name={icon} className="w-[22px] h-[22px]" />
        )}
      </span>
      <span className="text-[16px] font-semibold text-fg">{title}</span>
      <span className="mt-1 text-sm leading-snug text-muted">{desc}</span>
      {badge ? (
        <span className="mt-3 inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
          {badge}
        </span>
      ) : null}
    </>
  );
  return href ? (
    <Link href={href} className={base}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} disabled={disabled} className={base}>
      {inner}
    </button>
  );
}

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 border-b border-line last:border-b-0">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-sm text-fg font-medium text-right truncate">{children}</span>
    </div>
  );
}

function SectionCard({ icon, title, subtitle, action, children }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl border border-line bg-hover text-orange-500 flex items-center justify-center">
            <Icon name={icon} className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-[17px] font-semibold text-fg">{title}</h3>
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function AdminPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const userRole = role(session?.user?.role);
  const isSuperAdmin = userRole === "SUPERADMIN";
  const { showHidden, setShowHidden } = useHiddenView();
  const [verifPending, setVerifPending] = useState(0);
  useEffect(() => {
    if (!isSuperAdmin) return;
    fetch("/api/admin/verifications?filter=pendientes", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setVerifPending(j.pending || 0))
      .catch(() => {});
  }, [isSuperAdmin]);
  const isAdminish = userRole === "ADMIN" || isSuperAdmin;

  // Orden de las tarjetas que armó el superadmin arrastrando
  const [cardOrder, setCardOrder] = useState({ main: [], super: [] });
  useEffect(() => {
    if (!isSuperAdmin) return;
    fetch("/api/admin/ui-order", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.ok && setCardOrder({ main: j.main || [], super: j.super || [] }))
      .catch(() => {});
  }, [isSuperAdmin]);
  const saveCardOrder = (next) => {
    setCardOrder(next);
    fetch("/api/admin/ui-order", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) }).catch(() => {});
  };

  const [overview, setOverview] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState(null);
  const msgTimer = useRef(null);

  const flash = (text, ok) => {
    setMessage({ text, ok });
    clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMessage(null), 6000);
  };
  useEffect(() => () => clearTimeout(msgTimer.current), []);

  // Solo admins
  useEffect(() => {
    if (status === "unauthenticated") router.push("/");
    else if (status === "authenticated" && !isAdminish) router.push("/");
  }, [status, isAdminish, router]);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) setOverview(data);
    } catch {}
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || !isAdminish) return;
    loadOverview();
    const onVisible = () => document.visibilityState === "visible" && loadOverview();
    window.addEventListener("focus", loadOverview);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", loadOverview);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status, isAdminish, loadOverview]);

  // Superadmin: 1 ticket genérico para uno mismo (pruebas)
  const generateDirectTicket = async () => {
    if (!session?.user?.id) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/admin/tickets/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: session.user.id, cantidad: 1, status: "AVAILABLE" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) return flash(data?.error || "No se pudo generar el ticket", false);
      const t = Array.isArray(data?.tickets) ? data.tickets[0] : null;
      flash(`Ticket generado: ${t?.code ?? t?.displayCode ?? "—"}. Ya está en Mis tickets.`, true);
    } catch {
      flash("Error de conexión", false);
    } finally {
      setGenerating(false);
    }
  };

  if (status === "loading" || (status === "authenticated" && !isAdminish)) {
    return (
      <div className="min-h-screen bg-app app-glow">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 animate-pulse space-y-6">
          <div className="h-12 w-80 rounded-xl bg-hover" />
          <div className="h-14 rounded-xl bg-card border border-line" />
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-36 rounded-2xl bg-card border border-line" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const pending = overview?.pendingListings ?? 0;
  const reports = overview?.openReports ?? 0;
  const roleLabel = isSuperAdmin ? "Super Admin" : "Admin";

  const card = (id, props) => ({ id, node: <ActionCard {...props} /> });
  const mainCards = [
    card("crear-sorteo", { href: "/admin/crear-sorteo", tone: "orange", icon: "plus", title: "Crear Sorteo", desc: "Configurá y lanzá un nuevo sorteo" }),
    card("mis-sorteos", { href: "/mis-sorteos", tone: "violet", icon: "ticket", title: "Mis Sorteos", desc: "Gestioná tus sorteos activos y finalizados" }),
    card("crear-publicacion", { href: "/ventas/publicar", tone: "emerald", icon: "plus", title: "Crear Publicación", desc: "Agregá un nuevo producto digital" }),
    card("marketplace", { href: "/marketplace", tone: "cyan", icon: "gift", title: "Marketplace", desc: "Ver y administrar todas las publicaciones" }),
    card("pendientes", {
      href: "/admin/publicaciones-pendientes", tone: "amber", icon: "clock", title: "Publicaciones Pendientes",
      desc: "Revisión y aprobación de contenido pendiente",
      badge: pending > 0 ? `${pending} pendiente${pending !== 1 ? "s" : ""}` : null,
    }),
    card("reportes", {
      href: "/admin/reportes", tone: "purple", icon: "shield", title: "Denuncias y Ayuda", desc: "Atención a usuarios y reportes",
      badge: reports > 0 ? `${reports} abierta${reports !== 1 ? "s" : ""}` : null,
    }),
    card("productos", { href: "/admin/products", tone: "teal", icon: "list", title: "Administrar productos", desc: "Listar, editar y aprobar contenido" }),
    card("retiros", { href: "/admin/retiros", tone: "sky", icon: "swap", title: "Transferencias", desc: "Pedidos de retiro de billetera" }),
    card("mis-tickets", { href: "/mis-tickets", tone: "rose", icon: "ticket", title: "Mis Tickets", desc: "Revisá tus tickets" }),
  ];
  const superCards = [
    card("usuarios", { href: "/admin/usuarios", tone: "sky", icon: "users", title: "Usuarios", desc: "Perfiles, roles y suspensiones" }),
    card("verificaciones", {
      href: "/admin/verificaciones", tone: "sky", icon: "shield", title: "Verificar organizadores",
      desc: "Dar el ✓ a quienes organizan sorteos o venden contenido",
      badge: verifPending > 0 ? `${verifPending} para revisar` : null,
    }),
    card("carta", { href: "/admin/carta", tone: "rose", icon: "gift", title: "Gift Card", desc: "Regalarle plata a un usuario, con un HTML sorpresa" }),
    card("codigos", { href: "/admin/codigos", tone: "violet", icon: "tag", title: "Códigos amigo", desc: "Promociones para organizadores" }),
    card("estadisticas", { href: "/estadisticas", tone: "cyan", icon: "chart", title: "Estadísticas", desc: "Números de la plataforma" }),
    card("pagos", { href: "/admin/pagos", tone: "orange", icon: "swap", title: "Pagos por confirmar", desc: "Transferencias de compras" }),
    card("ventas", { href: "/admin/ventas", tone: "emerald", icon: "chart", title: "Ventas", desc: "Cada venta repartida: vendedor, referido, pozo y Riftea" }),
    card("actividad", { href: "/admin/actividad", tone: "teal", icon: "users", title: "Actividad", desc: "Quiénes están entrando a Riftea" }),
    card("albumes", { href: "/admin/albumes", tone: "violet", icon: "sparkles", title: "Álbumes de figuritas", desc: "Aprobar los álbumes que suben los artistas" }),
    card("orden-marketplace", { href: "/admin/orden-marketplace", tone: "amber", icon: "list", title: "Orden del marketplace", desc: "Fijar contenidos arriba y ordenar el resto" }),
    card("generar-ticket", {
      onClick: generateDirectTicket, loading: generating, disabled: generating, tone: "rose", icon: "bolt",
      title: generating ? "Generando…" : "Generar ticket", desc: "Crea 1 ticket de prueba para vos",
    }),
    card("generar-tickets", { href: "/admin/generar-tickets", tone: "purple", icon: "sparkles", title: "Generar múltiples", desc: "Crea tickets para usuarios" }),
  ];
  // Lo guardado primero (en su orden), después lo nuevo que no estaba
  const sortCards = (cards, saved) => {
    const pos = new Map((saved || []).map((id, i) => [id, i]));
    return [...cards].sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 999) - (pos.has(b.id) ? pos.get(b.id) : 999));
  };

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* Título */}
        <div className="flex items-center gap-4">
          <span className="w-14 h-14 rounded-2xl border border-orange-500/50 bg-orange-500/10 text-orange-500 flex items-center justify-center shadow-[0_0_28px_rgba(249,115,22,0.35)]">
            <Icon name="settings" className="w-7 h-7" />
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Panel de Administración</h1>
        </div>
        <p className="mt-4 text-lg text-muted">
          Bienvenido, {session?.user?.name} • <span className="text-orange-500">{session?.user?.email}</span>
        </p>

        {/* Ver ocultos (solo superadmin) */}
        {isSuperAdmin && (
          <div className="mt-6 rounded-xl border border-line bg-card px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-fg">🔗 Ver contenido y sorteos ocultos</div>
              <div className="text-sm text-muted">
                Los muestra en el Marketplace y en Sorteos como si fueran públicos, con la etiqueta &quot;Oculto&quot;. Solo lo ves vos; el resto sigue entrando solo con el link.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showHidden}
              onClick={() => setShowHidden(!showHidden)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${showHidden ? "bg-orange-500" : "bg-black/20 dark:bg-white/20"}`}
            >
              <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${showHidden ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </div>
        )}

        {/* Franja de estado */}
        <div className="mt-6 rounded-xl border border-line bg-card px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
          <span className="flex items-center gap-2 text-muted">
            <Icon name="award" className="w-4 h-4 text-orange-500" /> Rol actual:
            <span className="rounded-full bg-orange-500/15 px-2.5 py-0.5 text-xs font-semibold text-orange-600 dark:text-orange-400">{roleLabel}</span>
          </span>
          <span className="flex items-center gap-2 text-muted min-w-0">
            <Icon name="user" className="w-4 h-4" /> ID de usuario:
            <span className="font-mono text-[13px] text-fg truncate">{session?.user?.id}</span>
          </span>
          <span className="flex items-center gap-2 text-muted">
            <Icon name="shield" className="w-4 h-4 text-emerald-500" /> Estado del sistema:
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">Activo</span>
          </span>
        </div>

        {message && (
          <div
            role="status"
            className={`mt-5 rounded-xl border px-4 py-3 text-sm flex items-center gap-2 ${
              message.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
            }`}
          >
            <Icon name={message.ok ? "check" : "alert"} className="w-4 h-4 shrink-0" /> {message.text}
          </div>
        )}

        {/* Acciones principales (el superadmin las ordena manteniendo apretado y arrastrando) */}
        {isSuperAdmin && (
          <p className="mt-6 text-xs text-muted">✋ Mantené apretada una tarjeta y arrastrala para cambiarla de lugar.</p>
        )}
        <SortableGrid
          className={`${isSuperAdmin ? "mt-3" : "mt-8"} grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5`}
          itemClassName="grid"
          enabled={isSuperAdmin}
          items={sortCards(mainCards, cardOrder.main)}
          onReorder={(ids) => saveCardOrder({ ...cardOrder, main: ids })}
        />

        {/* Herramientas de superadmin */}
        {isSuperAdmin && (
          <>
            <h2 className="mt-10 mb-4 text-[11px] font-semibold uppercase tracking-[0.1em] text-violet-600 dark:text-violet-400">Herramientas de Superadmin</h2>
            <SortableGrid
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              itemClassName="grid"
              items={sortCards(superCards, cardOrder.super)}
              onReorder={(ids) => saveCardOrder({ ...cardOrder, super: ids })}
            />
          </>
        )}

        {/* Cuenta y resumen */}
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-5">
          <SectionCard icon="users" title="Información de la Cuenta">
            <Row label="Rol actual:">
              <span className="rounded-full bg-orange-500/15 px-2.5 py-0.5 text-xs font-semibold text-orange-600 dark:text-orange-400">{roleLabel}</span>
            </Row>
            <Row label="ID de usuario:">
              <span className="font-mono text-[13px]">{session?.user?.id}</span>
            </Row>
            <Row label="Correo:">{session?.user?.email}</Row>
            <Row label="Fecha de registro:">
              {overview?.memberSince ? new Date(overview.memberSince).toLocaleDateString("es-AR") : "—"}
            </Row>
          </SectionCard>

          <SectionCard
            icon="card"
            title="Transferencias y Billetera"
            subtitle="Resumen de plataforma"
            action={
              <Link href="/admin/retiros" className="text-sm font-medium text-orange-500 hover:text-orange-600 flex items-center gap-0.5">
                Ver <Icon name="chevronRight" className="w-4 h-4" />
              </Link>
            }
          >
            <Row label="Total ventas">
              {overview ? `${pesos(overview.salesTotal / 100)} · ${overview.salesCount} compras` : "—"}
            </Row>
            <Row label="Sorteos activos">{overview ? overview.activeRaffles : "—"}</Row>
            <Row label="Compras pendientes">{overview ? overview.pendingPurchases : "—"}</Row>
            <Row label="Saldo en billeteras">{overview ? pesos(overview.walletOwedCents / 100) : "—"}</Row>
            <Row label="Transferencias por pagar">{overview ? pesos(overview.walletPendingWithdrawCents / 100) : "—"}</Row>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

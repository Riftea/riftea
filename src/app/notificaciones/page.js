// app/notificaciones/page.js
"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Icon from "@/components/ui/icons";
import { isModerationNotification, notificationKind, routeForNotification, timeAgo, xmasClass } from "@/lib/notify-ui";

/* ============ Item de notificación con swipe ============ */
function NotificationItem({ notification, onMarkRead, onDelete, onOpen }) {
  const [isDragging, setIsDragging] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [startX, setStartX] = useState(0);
  const moved = Math.abs(dragX) > 6;

  const handleStart = (clientX) => {
    setIsDragging(true);
    setStartX(clientX);
  };
  const handleMove = (clientX) => {
    if (!isDragging) return;
    setDragX(Math.max(Math.min(clientX - startX, 120), -120));
  };
  const handleEnd = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (Math.abs(dragX) > 80) handleDelete();
    else setDragX(0);
  };

  const handleDelete = async () => {
    try {
      const res = await fetch("/api/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notification.id }),
      });
      if (res.ok) onDelete(notification.id);
      else setDragX(0);
    } catch (error) {
      console.error("Error eliminando notificación:", error);
      setDragX(0);
    }
  };

  const kind = notificationKind(notification);
  const unread = !notification.read;

  return (
    <div className="relative overflow-hidden rounded-xl border border-line">
      <div
        className="absolute inset-0 bg-red-500/10 flex items-center justify-center gap-2 text-red-500 text-sm font-medium"
        style={{ opacity: Math.abs(dragX) / 120 }}
      >
        <Icon name="trash" className="w-4 h-4" /> Eliminar
      </div>

      <div
        className={`group relative select-none bg-card ${unread ? "dark:bg-white/[0.06]" : ""} ${xmasClass(notification)}`}
        style={{ transform: `translateX(${dragX}px)`, transition: isDragging ? "none" : "transform 0.3s ease" }}
        onTouchStart={(e) => handleStart(e.touches[0].clientX)}
        onTouchMove={(e) => handleMove(e.touches[0].clientX)}
        onTouchEnd={handleEnd}
        onMouseDown={(e) => handleStart(e.clientX)}
        onMouseMove={(e) => isDragging && handleMove(e.clientX)}
        onMouseUp={handleEnd}
        onMouseLeave={() => isDragging && handleEnd()}
      >
        {unread && <span className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full bg-orange-500" aria-hidden />}
        <div
          role="button"
          tabIndex={0}
          onClick={() => !moved && onOpen(notification)}
          onKeyDown={(e) => e.key === "Enter" && onOpen(notification)}
          className="flex items-start gap-3.5 px-4 sm:px-5 py-4 cursor-pointer hover:bg-hover focus-visible:bg-hover outline-none transition-colors"
        >
          <span className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${kind.tone}`}>
            <Icon name={kind.icon} className="w-5 h-5" />
          </span>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {notification.title && (
                <span className={`text-[15px] leading-snug text-fg ${unread ? "font-semibold" : "font-medium"}`}>{notification.title}</span>
              )}
              {isModerationNotification(notification) && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  Moderación
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm leading-relaxed text-muted break-words">{notification.message}</p>
            <p
              className="mt-1.5 text-xs text-subtle"
              title={new Date(notification.createdAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
            >
              {timeAgo(notification.createdAt)}
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
            {unread && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkRead(notification.id);
                }}
                className="p-2 rounded-lg text-subtle hover:text-fg hover:bg-hover transition-colors"
                title="Marcar como leída"
                aria-label="Marcar como leída"
              >
                <Icon name="check" className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleDelete();
              }}
              className="p-2 rounded-lg text-subtle hover:text-red-500 hover:bg-red-500/10 transition-colors"
              title="Eliminar"
              aria-label="Eliminar"
            >
              <Icon name="trash" className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ===================== Página ===================== */
export default function NotificationsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("todas"); // 'todas', 'no_leidas', 'leidas'
  const role = String(session?.user?.role || "").toLowerCase();
  const isAdmin = role === "admin" || role === "superadmin";

  const loadNotifications = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data) ? data : []);
      } else {
        console.error("Error cargando notificaciones");
      }
    } catch (error) {
      console.error("Error:", error);
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/");
      return;
    }
    if (status === "loading") return;
    loadNotifications();
  }, [session, status, router, loadNotifications]);

  const markRead = useCallback(async (id) => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      }
    } catch (error) {
      console.error("Error marcando como leída:", error);
    }
  }, []);

  const [confirmClear, setConfirmClear] = useState(false);

  const deleteNotification = useCallback((id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  // ============ Acciones masivas ============
  const markAllAsRead = useCallback(async () => {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    // 1) Intento bulk
    try {
      const bulk = await fetch("/api/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (bulk.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        return;
      }
    } catch {}

    // 2) Fallback: de a una (en paralelo controlado)
    try {
      await Promise.all(
        unreadIds.map((id) =>
          fetch("/api/notifications", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
          })
        )
      );
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (e) {
      console.error("Error marcando todas como leídas:", e);
    }
  }, [notifications]);

  const deleteAll = useCallback(async () => {
    if (notifications.length === 0) return;
    setConfirmClear(false);

    // 1) Intento bulk
    try {
      const bulk = await fetch("/api/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (bulk.ok) {
        setNotifications([]);
        return;
      }
    } catch {}

    // 2) Fallback: de a una (en paralelo)
    try {
      await Promise.all(
        notifications.map((n) =>
          fetch("/api/notifications", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: n.id }),
          })
        )
      );
      setNotifications([]);
    } catch (e) {
      console.error("Error eliminando todas:", e);
    }
  }, [notifications]);

  // ============ Derivados ============
  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const filteredNotifications = useMemo(() => {
    if (filter === "no_leidas") return notifications.filter((n) => !n.read);
    if (filter === "leidas") return notifications.filter((n) => n.read);
    return notifications;
  }, [notifications, filter]);

  const pendingModerationCount = useMemo(
    () => notifications.filter(isModerationNotification).length,
    [notifications]
  );

  const openNotification = useCallback(
    (n) => {
      if (!n.read) markRead(n.id);
      router.push(routeForNotification(n, { isAdmin: role === "admin", isSuper: role === "superadmin" }));
    },
    [markRead, router, role]
  );

  // ============ UI ============
  const filters = [
    { id: "todas", label: "Todas", count: notifications.length },
    { id: "no_leidas", label: "No leídas", count: unreadCount },
    { id: "leidas", label: "Leídas", count: notifications.length - unreadCount },
  ];

  if (status === "loading" || loading) {
    return (
      <div className="min-h-screen bg-app app-glow">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-3 animate-pulse">
          <div className="h-8 w-56 rounded-lg bg-hover" />
          <div className="h-4 w-72 rounded bg-hover" />
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-card border border-line" />
          ))}
        </div>
      </div>
    );
  }

  if (!session) return null;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* Título */}
        <div className="flex items-center gap-4 mb-6">
          <span className="w-12 h-12 rounded-xl border border-orange-500/40 bg-orange-500/10 text-orange-500 flex items-center justify-center shadow-[0_0_24px_rgba(249,115,22,0.25)]">
            <Icon name="bell" className="w-6 h-6" />
          </span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Notificaciones</h1>
            <p className="text-sm text-muted mt-0.5">
              {unreadCount > 0
                ? `Tenés ${unreadCount} notificación${unreadCount !== 1 ? "es" : ""} sin leer`
                : "Estás al día"}
            </p>
          </div>
        </div>

        {/* Aviso moderación para admins */}
        {isAdmin && pendingModerationCount > 0 && (
          <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-amber-700 dark:text-amber-300">
              <Icon name="clock" className="w-4 h-4 shrink-0" />
              <span>
                <b>{pendingModerationCount}</b> aviso{pendingModerationCount !== 1 ? "s" : ""} de moderación
              </span>
            </div>
            <button
              onClick={() => router.push("/admin/publicaciones-pendientes")}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-500 text-white hover:bg-amber-600 transition-colors"
            >
              Ir a revisar
            </button>
          </div>
        )}

        {/* Filtros y acciones */}
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-card border border-line" role="tablist">
            {filters.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  filter === f.id ? "bg-orange-500 text-white shadow-sm" : "text-muted hover:text-fg"
                }`}
              >
                {f.label}
                <span className={`ml-1.5 text-xs ${filter === f.id ? "text-white/80" : "text-subtle"}`}>{f.count}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={loadNotifications}
              className="p-2 rounded-lg text-muted hover:text-fg hover:bg-hover transition-colors"
              title="Actualizar"
              aria-label="Actualizar"
            >
              <Icon name="refresh" className="w-4 h-4" />
            </button>
            {unreadCount > 0 && (
              <button
                onClick={markAllAsRead}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted hover:text-fg hover:bg-hover transition-colors"
              >
                <Icon name="checkAll" className="w-4 h-4" /> Marcar todas
              </button>
            )}
            {notifications.length > 0 &&
              (confirmClear ? (
                <span className="flex items-center gap-1.5 text-sm pl-1">
                  <span className="text-muted">¿Borrar todas?</span>
                  <button onClick={deleteAll} className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700">
                    Sí
                  </button>
                  <button onClick={() => setConfirmClear(false)} className="px-2.5 py-1 rounded-lg border border-line hover:bg-hover">
                    No
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmClear(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted hover:text-red-500 hover:bg-red-500/10 transition-colors"
                >
                  <Icon name="trash" className="w-4 h-4" /> Borrar todas
                </button>
              ))}
          </div>
        </div>

        {/* Lista */}
        {filteredNotifications.length === 0 ? (
          <div className="rounded-xl border border-line bg-card px-6 py-14 text-center">
            <span className="mx-auto mb-4 w-14 h-14 rounded-2xl bg-hover flex items-center justify-center text-subtle">
              <Icon name="inbox" className="w-7 h-7" />
            </span>
            <p className="font-medium">
              {filter === "todas" && "No tenés notificaciones"}
              {filter === "no_leidas" && "No tenés notificaciones sin leer"}
              {filter === "leidas" && "No tenés notificaciones leídas"}
            </p>
            <p className="text-sm text-muted mt-1">Te avisamos acá cuando pase algo con tus sorteos, tickets o compras.</p>
          </div>
        ) : (
          <>
            <div className="space-y-2.5">
              {filteredNotifications.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onMarkRead={markRead}
                  onDelete={deleteNotification}
                  onOpen={openNotification}
                />
              ))}
            </div>
            <p className="mt-4 text-center text-xs text-subtle sm:hidden">Deslizá una notificación hacia un costado para borrarla</p>
          </>
        )}
      </div>
    </div>
  );
}

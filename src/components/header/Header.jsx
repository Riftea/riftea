// app/components/header/Header.jsx
"use client";
import React, { useState, useRef, useEffect, useMemo } from "react";
import { useSession, signIn, signOut } from "next-auth/react";
import { useRouter, usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import Icon from "@/components/ui/icons";
import { routeForNotification, notificationKind, timeAgo, xmasClass } from "@/lib/notify-ui";
import useCarta from "@/components/carta/useCarta";
import { useTheme } from "@/components/theme/ThemeProvider";

/* ========================= Constantes ========================= */

const BASE_TITLE = "Riftea";

/* ========================= Helpers ========================= */

/* ========= Notificación individual con swipe + deshacer ========= */

function NotificationItem({
  notification,
  onMarkRead,
  onDelete,
  onNotificationClick,
}) {
  const [isDragging, setIsDragging] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [startX, setStartX] = useState(0);
  const [showUndoMessage, setShowUndoMessage] = useState(false);
  const [isDeleted, setIsDeleted] = useState(false);
  const itemRef = useRef(null);
  const undoTimeoutRef = useRef(null);

  const handleTouchStart = (e) => {
    if (showUndoMessage) return;
    setIsDragging(true);
    setStartX(e.touches[0].clientX);
  };

  const handleTouchMove = (e) => {
    if (!isDragging || showUndoMessage) return;
    const currentX = e.touches[0].clientX;
    const deltaX = currentX - startX;
    setDragX(Math.max(Math.min(deltaX, 120), -120));
  };

  const handleTouchEnd = () => {
    if (!isDragging || showUndoMessage) return;
    setIsDragging(false);
    if (Math.abs(dragX) > 80) {
      handleShowUndo();
    } else {
      setDragX(0);
    }
  };

  const handleMouseDown = (e) => {
    if (showUndoMessage) return;
    setIsDragging(true);
    setStartX(e.clientX);
  };

  const handleMouseMove = (e) => {
    if (!isDragging || showUndoMessage) return;
    const currentX = e.clientX;
    const deltaX = currentX - startX;
    setDragX(Math.max(Math.min(deltaX, 120), -120));
  };

  const handleMouseUp = () => {
    if (!isDragging || showUndoMessage) return;
    setIsDragging(false);
    if (Math.abs(dragX) > 80) {
      handleShowUndo();
    } else {
      setDragX(0);
    }
  };

  const handleShowUndo = () => {
    setDragX(0);
    setShowUndoMessage(true);
    // Auto-eliminar después de 2 segundos si no se deshace
    undoTimeoutRef.current = setTimeout(() => {
      handleConfirmDelete();
    }, 2000);
  };

  const handleUndo = () => {
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    setShowUndoMessage(false);
    setDragX(0);
  };

  const handleConfirmDelete = async () => {
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    setIsDeleted(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notification.id }),
      });
      if (res.ok) {
        setTimeout(() => {
          onDelete(notification.id);
        }, 300);
      } else {
        console.error("Error eliminando notificación");
        setIsDeleted(false);
        setShowUndoMessage(false);
      }
    } catch (error) {
      console.error("Error eliminando notificación:", error);
      setIsDeleted(false);
      setShowUndoMessage(false);
    }
  };

  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const handleMouseMoveGlobal = (e) => handleMouseMove(e);
    const handleMouseUpGlobal = () => handleMouseUp();

    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMoveGlobal);
      document.addEventListener("mouseup", handleMouseUpGlobal);
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMoveGlobal);
      document.removeEventListener("mouseup", handleMouseUpGlobal);
    };
  }, [isDragging, startX, dragX]);

  if (isDeleted) {
    return <div className="h-0 opacity-0 transition-all duration-300" />;
  }

  const kind = notificationKind(notification);

  return (
    <div className="relative overflow-hidden border-b border-line last:border-b-0">
      {showUndoMessage ? (
        <div className="px-4 py-3 bg-hover flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm text-muted">
            <Icon name="trash" className="w-4 h-4" /> Eliminaste la notificación
          </span>
          <button
            onClick={handleUndo}
            className="px-2.5 py-1 text-xs font-semibold text-fg rounded-md border border-line hover:bg-hover transition-colors"
          >
            Deshacer
          </button>
        </div>
      ) : (
        <>
          {/* Fondo al deslizar para borrar */}
          <div
            className="absolute inset-0 bg-red-500/10 flex items-center justify-center gap-2 text-red-500 text-sm font-medium"
            style={{ opacity: Math.abs(dragX) / 120 }}
          >
            <Icon name="trash" className="w-4 h-4" /> Eliminar
          </div>

          <div
            ref={itemRef}
            className={`relative bg-elev select-none ${xmasClass(notification)}`}
            style={{ transform: `translateX(${dragX}px)`, transition: isDragging ? "none" : "transform 0.3s ease" }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onMouseDown={handleMouseDown}
          >
            <div
              role="button"
              tabIndex={0}
              className="group px-4 py-3 flex items-start gap-3 cursor-pointer hover:bg-hover focus-visible:bg-hover outline-none transition-colors"
              onClick={() => onNotificationClick && onNotificationClick(notification)}
              onKeyDown={(e) => e.key === "Enter" && onNotificationClick && onNotificationClick(notification)}
            >
              <span className={`mt-0.5 shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${kind.tone}`}>
                <Icon name={kind.icon} className="w-4 h-4" />
              </span>
              <div className="flex-1 min-w-0">
                {notification.title && (
                  <div className={`text-[13.5px] leading-snug text-fg ${!notification.read ? "font-semibold" : "font-medium"}`}>
                    {notification.title}
                  </div>
                )}
                <div className="text-[13px] leading-snug text-muted break-words line-clamp-3">{notification.message}</div>
                <div className="mt-1 text-xs text-subtle">{timeAgo(notification.createdAt)}</div>
              </div>
              <div className="shrink-0 flex flex-col items-end gap-2 pt-1">
                {!notification.read && <span className="w-2 h-2 rounded-full bg-orange-500" aria-label="No leída" />}
                {!notification.read && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onMarkRead(notification.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded text-subtle hover:text-fg hover:bg-hover transition"
                    title="Marcar como leída"
                    aria-label="Marcar como leída"
                  >
                    <Icon name="check" className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================= Header ============================= */

export default function Header() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  const [notifOpen, setNotifOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [reportsCount, setReportsCount] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const carta = useCarta(); // 🎅 solo si Papá Noel le dejó algo a este usuario
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [bulkWorking, setBulkWorking] = useState(false);
  const [dropdownTop, setDropdownTop] = useState(0);

  const notifRef = useRef(null);
  const menuRef = useRef(null);
  const headerRef = useRef(null);

  // Favicon handling
  const faviconLinkRef = useRef(null);
  const originalFaviconHrefRef = useRef(null);

  /* Posición dropdowns (mobile fija + desktop absoluta) */
  useEffect(() => {
    const calculateDropdownPosition = () => {
      if (headerRef.current) {
        const headerRect = headerRef.current.getBoundingClientRect();
        setDropdownTop(headerRect.bottom + 8);
      }
    };
    calculateDropdownPosition();
    window.addEventListener("resize", calculateDropdownPosition);
    window.addEventListener("orientationchange", calculateDropdownPosition);
    return () => {
      window.removeEventListener("resize", calculateDropdownPosition);
      window.removeEventListener("orientationchange", calculateDropdownPosition);
    };
  }, [notifOpen, menuOpen]);

  /* Cerrar dropdowns al hacer click fuera */
  useEffect(() => {
    function handleDown(e) {
      if (notifRef.current && !notifRef.current.contains(e.target))
        setNotifOpen(false);
      if (menuRef.current && !menuRef.current.contains(e.target))
        setMenuOpen(false);
    }
    document.addEventListener("click", handleDown);
    document.addEventListener("pointerdown", handleDown);
    return () => {
      document.removeEventListener("click", handleDown);
      document.removeEventListener("pointerdown", handleDown);
    };
  }, []);

  /* Cargar notificaciones (al entrar, cada 30 s y al volver a la pestaña) */
  const sessionUserId = session?.user?.id || null;
  useEffect(() => {
    let abort = false;
    let firstLoad = true;
    async function loadNotifications() {
      if (!sessionUserId) {
        setNotifications([]);
        return;
      }
      if (firstLoad) setLoading(true);
      firstLoad = false;
      try {
        const res = await fetch("/api/notifications");
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const data = await res.json();
        if (!abort) setNotifications(Array.isArray(data) ? data : []);
      } catch (err) {
        // Si falla una actualización, se mantiene la lista que ya había
        console.error("Error cargando notificaciones:", err);
      } finally {
        if (!abort) setLoading(false);
      }
    }
    loadNotifications();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") loadNotifications();
    }, 30000);
    const onVisible = () => {
      if (document.visibilityState === "visible") loadNotifications();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      abort = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [sessionUserId]);

  /* Acciones unitarias */
  const markRead = async (id) => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
    } catch (err) {
      console.error("Error marcando como leído:", err);
    }
  };

  /* Al abrir la campana: todas quedan vistas (el número se limpia) */
  const markAllRead = async () => {
    if (!notifications.some((n) => !n.read)) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await fetch("/api/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
    } catch (err) {
      console.error("Error marcando todas como leídas:", err);
    }
  };

  const deleteNotification = (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  /* Eliminar todas (icono sutil de tachito) */
  const deleteAll = async () => {
    if (notifications.length === 0) return;
    setConfirmClear(false);
    setBulkWorking(true);
    // 1) Intento bulk
    try {
      const bulk = await fetch("/api/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (bulk.ok) {
        setNotifications([]);
        setBulkWorking(false);
        return;
      }
    } catch {}
    // 2) Fallback en paralelo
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
    } finally {
      setBulkWorking(false);
    }
  };

  /* Click en una notificación */
  const handleNotificationClick = (notification) => {
    setNotifOpen(false);
    if (notification && !notification.read) {
      markRead(notification.id);
    }

    const role = (session?.user?.role || "user").toString().toLowerCase();
    const isAdmin = role === "admin";
    const isSuper = role === "superadmin";

    const target = routeForNotification(notification, { isAdmin, isSuper });
    router.push(target);
  };

  /* Contadores y roles */
  // En la campana solo el "hola de nuevo" más reciente (el historial completo queda en /notificaciones)
  const isLoginNotif = (n) => n?.subtype === "LOGIN" || n?.title === "¡Hola de nuevo!";
  const latestLoginId = notifications.find(isLoginNotif)?.id;
  const bellNotifications = notifications.filter((n) => !isLoginNotif(n) || n.id === latestLoginId);
  const unreadCount = bellNotifications.filter((n) => !n.read).length;
  const unreadActionableCount = useMemo(
    () =>
      notifications.filter(
        (n) => !n.read && (n.isActionable === undefined || n.isActionable === true)
      ).length,
    [notifications]
  );

  const role = (session?.user?.role || "user").toString().toLowerCase();
  const isAdmin = role === "admin";
  const isSuper = role === "superadmin";
  const moderationCount = pendingCount;
  const showModerationBadge = (isAdmin || isSuper) && moderationCount > 0;

  /* Publicaciones pendientes reales (no deducidas de notificaciones viejas) */
  useEffect(() => {
    if (!(isAdmin || isSuper)) {
      setPendingCount(0);
      return;
    }
    let abort = false;
    async function loadPending() {
      try {
        const res = await fetch("/api/admin/pending-count", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!abort && res.ok) {
          setPendingCount(Number(data?.count) || 0);
          setReportsCount(Number(data?.reports) || 0);
        }
      } catch {}
    }
    loadPending();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") loadPending();
    }, 30000);
    window.addEventListener("focus", loadPending);
    return () => {
      abort = true;
      clearInterval(interval);
      window.removeEventListener("focus", loadPending);
    };
  }, [isAdmin, isSuper]);

  /* ======= Título y Favicon con badge ======= */

  // Asegura que tengamos un <link rel="icon"> y recordá el href original
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!faviconLinkRef.current) {
      let link =
        document.querySelector('link[rel="icon"]') ||
        document.querySelector('link[rel="shortcut icon"]');
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      faviconLinkRef.current = link;
      originalFaviconHrefRef.current = link.href || "/favicon.ico";
    }
  }, []);

  // Dibuja un favicon con badge (99+ cap)
  async function generateFaviconWithBadge(baseHref, count) {
    const c = document.createElement("canvas");
    const size = 64;
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    // 1) base: intentamos cargar el favicon original
    await new Promise((resolve) => {
      try {
        const img = new window.Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            ctx.drawImage(img, 0, 0, size, size);
          } catch {}
          resolve();
        };
        img.onerror = () => resolve();
        img.src = baseHref || "/favicon.ico";
      } catch {
        resolve();
      }
    });

    // 2) badge
    const n = Math.min(999, Math.max(1, Number(count) || 0));
    const text = n > 99 ? "99+" : String(n);

    // círculo
    const r = 18;
    const cx = size - 16;
    const cy = 16;
    ctx.beginPath();
    ctx.fillStyle = "#E11D48"; // rose-600
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // texto
    ctx.fillStyle = "#fff";
    ctx.font = "bold 28px system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy + 1);

    return c.toDataURL("image/png");
  }

  // Actualiza título y favicon cuando cambia el contador o el estado del dropdown
  useEffect(() => {
    if (typeof document === "undefined") return;

    const count = notifOpen ? 0 : unreadActionableCount;

    // Título de la pestaña
    document.title = count > 0 ? `(${count}) ${BASE_TITLE}` : BASE_TITLE;

    // Favicon
    const link = faviconLinkRef.current;
    const original = originalFaviconHrefRef.current;
    let cancelled = false;

    (async () => {
      try {
        if (!link) return;
        if (count <= 0) {
          // restaurar
          if (original) link.href = original;
          return;
        }
        const dataUrl = await generateFaviconWithBadge(original, count);
        if (!cancelled && dataUrl) {
          link.href = dataUrl;
        }
      } catch {
        // si algo falla, restaurar
        if (link && original) link.href = original;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [unreadActionableCount, notifOpen]);

  // Restaurar favicon si el componente se desmonta
  useEffect(() => {
    return () => {
      const link = faviconLinkRef.current;
      const original = originalFaviconHrefRef.current;
      if (link && original) {
        try {
          link.href = original;
        } catch {}
      }
      if (typeof document !== "undefined") {
        document.title = BASE_TITLE;
      }
    };
  }, []);

  /* Cerrar sesión: en página de sorteo quedate en la misma URL */
  const handleSignOut = async () => {
    try {
      const isRafflePath =
        /^\/sorteo\/[^/?#]+(\/.*)?$/.test(pathname || "") ||
        /^\/raffles\/[^/?#]+(\/.*)?$/.test(pathname || "");
      if (isRafflePath) {
        await signOut({ redirect: false });
        setMenuOpen(false);
        setNotifOpen(false);
        router.refresh();
      } else {
        await signOut({ callbackUrl: "/" });
      }
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
      setMenuOpen(false);
      setNotifOpen(false);
      router.refresh();
    }
  };

  /* ======================= Menú y atajos fijados ======================= */

  const { theme, setTheme } = useTheme();

  const sections = [
    {
      items: [
        { href: "/perfil", label: "Mi perfil", icon: "user" },
        { href: "/billetera", label: "Mi billetera", icon: "wallet" },
        { href: "/?elegir-inicio=1", label: "Página de inicio", icon: "settings" },
      ],
    },
    {
      title: "Comprar y participar",
      items: [
        { href: "/sorteos", label: "Explorar sorteos", icon: "cart" },
        { href: "/marketplace", label: "Contenido digital", icon: "book" },
        { href: "/mis-tickets", label: "Mis tickets", icon: "ticket" },
        { href: "/mis-compras", label: "Mis compras (descargas)", short: "Mis compras", icon: "download" },
        { href: "/premios", label: "Mis premios", icon: "gift" },
        { href: "/albumes", label: "Álbumes de figuritas", short: "Álbumes", icon: "book" },
        { href: "/sobres", label: "Mis sobres", icon: "gift" },
        { href: "/sorteos?filter=favorites", label: "Favoritos", icon: "heart" },
      ],
    },
    {
      title: "Vender y sortear",
      items: [
        { href: "/ventas/publicar", label: "Crear (contenido o sorteo)", short: "Crear", icon: "plusCircle" },
        ...(sessionUserId ? [{ href: `/tienda/${sessionUserId}`, label: "Mi tienda", icon: "gift" }] : []),
        { href: "/ventas", label: "Mis ventas", icon: "bag" },
        { href: "/mis-sorteos", label: "Mis sorteos", icon: "calendar" },
        { href: "/referidos", label: "Mis referidos", icon: "users" },
      ],
    },
    {
      title: "Administración",
      tone: "text-sky-600 dark:text-sky-400",
      show: isAdmin || isSuper,
      items: [
        { href: "/admin", label: "Panel de admin", icon: "settings" },
        { href: "/admin/publicaciones-pendientes", label: "Publicaciones pendientes", short: "Pendientes", icon: "alert", badge: moderationCount },
        { href: "/admin/reportes", label: "Denuncias y ayuda", short: "Denuncias", icon: "chat", badge: reportsCount },
        { href: "/admin/retiros", label: "Transferencias de billetera", short: "Transferencias", icon: "swap" },
      ],
    },
    {
      title: "Superadmin",
      tone: "text-violet-600 dark:text-violet-400",
      show: isSuper,
      items: [
        { href: "/estadisticas", label: "Estadísticas", icon: "chart" },
        { href: "/admin/codigos", label: "Códigos amigo", icon: "tag" },
      ],
    },
  ].filter((sec) => sec.show !== false);

  const allItems = [...sections.flatMap((sec) => sec.items), { href: "/ayuda", label: "Ayuda", icon: "help" }];
  const itemByHref = Object.fromEntries(allItems.map((it) => [it.href, it]));

  const MAX_PINS = 8;
  const pinsKey = sessionUserId ? `riftea:atajos:${sessionUserId}` : null;
  const [pins, setPins] = useState([]);
  const [editingPins, setEditingPins] = useState(false);
  const dragHrefRef = useRef(null);

  // Cargar atajos guardados en este navegador
  useEffect(() => {
    if (!pinsKey) {
      setPins([]);
      return;
    }
    try {
      const saved = JSON.parse(window.localStorage.getItem(pinsKey) || "[]");
      setPins(Array.isArray(saved) ? saved.filter((h) => typeof h === "string") : []);
    } catch {
      setPins([]);
    }
  }, [pinsKey]);

  const savePins = (next) => {
    setPins(next);
    if (!pinsKey) return;
    try {
      window.localStorage.setItem(pinsKey, JSON.stringify(next));
    } catch {}
  };

  const togglePin = (href) => {
    if (pins.includes(href)) savePins(pins.filter((h) => h !== href));
    else if (pins.length < MAX_PINS) savePins([...pins, href]);
  };

  const movePin = (from, to) => {
    if (!from || !to || from === to) return;
    const next = pins.filter((h) => h !== from);
    next.splice(next.indexOf(to) + (pins.indexOf(from) < pins.indexOf(to) ? 1 : 0), 0, from);
    savePins(next);
  };

  // Solo los atajos que este usuario puede ver (si pierde un rol, desaparecen solos)
  const visiblePins = pins.map((h) => itemByHref[h]).filter(Boolean);
  const showPinBar = !!session && visiblePins.length > 0;
  useEffect(() => {
    if (visiblePins.length === 0) setEditingPins(false);
  }, [visiblePins.length]);

  const isActive = (href) => {
    if (href.includes("?")) return false;
    return href === "/" ? pathname === "/" : pathname === href;
  };
  const isSectionActive = (href) => (href === "/" ? pathname === "/" : pathname === href || pathname?.startsWith(href + "/"));

  const navLinks = [
    { href: "/", label: "Inicio" },
    { href: "/marketplace", label: "Marketplace" },
    { href: "/sorteos", label: "Sorteos" },
    ...(session ? [{ href: "/mis-tickets", label: "Mis Tickets" }] : []),
    ...(isAdmin || isSuper ? [{ href: "/admin", label: "Panel Admin", short: "Admin" }] : []),
  ];

  const Badge = ({ n }) =>
    n > 0 ? (
      <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">
        {Math.min(n, 99)}
      </span>
    ) : null;

  const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
  const visibleH = typeof window !== "undefined" ? window.visualViewport?.height || window.innerHeight : 800;
  const dropStyle = (desktopMax) => ({
    top: isMobile ? `${dropdownTop}px` : "calc(100% + 10px)",
    // En el celu, 100vh incluye la parte tapada por la barra del navegador: usamos el alto visible real
    maxHeight: isMobile ? `${Math.max(240, visibleH - dropdownTop - 16)}px` : desktopMax,
  });
  const dropBox =
    "fixed inset-x-3 bg-elev text-fg rounded-xl border border-line shadow-2xl shadow-black/20 dark:shadow-black/60 z-[9999] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full";

  const renderRow = (it) => {
    const pinned = pins.includes(it.href);
    const full = !pinned && pins.length >= MAX_PINS;
    const active = isActive(it.href);
    return (
      <div
        key={it.href}
        className={`group flex items-center rounded-lg transition-colors hover:bg-hover focus-within:bg-hover ${
          active ? "bg-hover" : ""
        }`}
      >
        <Link
          href={it.href}
          onClick={() => setMenuOpen(false)}
          className={`flex-1 min-w-0 flex items-center gap-3 pl-3 pr-1 py-2 text-[14px] outline-none ${
            active ? "text-fg font-medium" : "text-fg/85"
          }`}
        >
          <Icon name={it.icon} className={`w-[18px] h-[18px] shrink-0 ${active ? "text-orange-500" : "text-muted"}`} />
          <span className="truncate">{it.label}</span>
          <span className="ml-auto">
            <Badge n={it.badge} />
          </span>
        </Link>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePin(it.href);
          }}
          disabled={full}
          aria-pressed={pinned}
          aria-label={pinned ? `Quitar "${it.label}" de la barra` : `Fijar "${it.label}" en la barra`}
          title={full ? `Máximo ${MAX_PINS} atajos` : pinned ? "Quitar de la barra" : "Fijar en la barra"}
          className={`mr-1 p-1.5 rounded-md transition-all outline-none focus-visible:opacity-100 disabled:cursor-not-allowed ${
            pinned
              ? "text-muted hover:text-fg"
              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 text-subtle/60 hover:text-fg"
          }`}
        >
          <Icon name="bookmark" filled={pinned} className="w-4 h-4" />
        </button>
      </div>
    );
  };

  const themeOptions = [
    { id: "claro", label: "Claro", icon: "sun" },
    { id: "oscuro", label: "Oscuro", icon: "moon" },
    { id: "sistema", label: "Auto", icon: "monitor" },
  ];

  /* ============================= UI ============================= */

  return (
    <>
      <header
        ref={headerRef}
        className="fixed top-0 left-0 w-full bg-header backdrop-blur-md text-fg border-b border-line z-50"
      >
        <div className="max-w-7xl mx-auto h-[76px] flex justify-between items-center px-4 sm:px-6">
          {/* Logo + navegación */}
          <div className="flex items-center gap-3 lg:gap-6 h-full min-w-0">
            <Link href="/" className="flex items-center gap-2.5 shrink-0" aria-label="Riftea, inicio">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/riftea-icon.svg" alt="" width={36} height={36} className="w-9 h-9" />
              <span className="text-[22px] font-bold tracking-tight text-fg md:max-lg:hidden">Riftea</span>
            </Link>
            <nav className="hidden md:flex items-stretch h-full min-w-0 gap-0 lg:gap-1 border-l border-line pl-2 lg:pl-5 overflow-x-auto no-scrollbar">
              {navLinks.map((l) => {
                const active = isSectionActive(l.href);
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    className={`relative flex shrink-0 items-center whitespace-nowrap px-1 lg:px-3 text-sm lg:text-[15px] transition-colors ${
                      active ? "text-orange-500 font-semibold" : "text-muted hover:text-fg"
                    }`}
                  >
                    <span className={`px-2 lg:px-2.5 py-1.5 rounded-lg ${active ? "bg-orange-500/10" : ""}`}>
                      {l.short ? (<><span className="xl:hidden">{l.short}</span><span className="hidden xl:inline">{l.label}</span></>) : l.label}
                    </span>
                    {active && <span className="absolute left-1 right-1 lg:left-3 lg:right-3 bottom-0 h-0.5 rounded-full bg-orange-500" />}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {carta && (
              <Link href="/carta" aria-label="Papá Noel te dejó algo" className="rf-xmas rf-xmas-on inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-black">
                <span className="text-xl leading-none" aria-hidden="true">🎅</span>
                <span className="hidden sm:inline md:max-lg:hidden">PAPÁ NOEL</span>
              </Link>
            )}
            {/* ＋ Crear: contenido o sorteo */}
            {session && (
              <Link
                href="/ventas/publicar"
                className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600 sm:px-4"
                aria-label="Crear contenido o sorteo"
              >
                <span className="text-lg leading-none">＋</span>
                <span className="hidden sm:inline md:max-lg:hidden">Crear</span>
              </Link>
            )}
            {/* Campana de notificaciones */}
            {session && (
              <div className="relative" ref={notifRef}>
                <button
                  aria-label="Notificaciones"
                  onClick={(e) => {
                    e.stopPropagation();
                    const opening = !notifOpen;
                    setNotifOpen(opening);
                    if (opening) markAllRead();
                  }}
                  className={`relative p-2 rounded-lg text-muted hover:text-fg hover:bg-hover transition-colors ${notifOpen ? "bg-hover text-fg" : ""}`}
                >
                  <Icon name="bell" className="h-6 w-6" />
                  {unreadCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold leading-none text-white bg-red-500 rounded-full ring-2 ring-[var(--app-bg)]">
                      {Math.min(unreadCount, 99)}
                    </span>
                  )}
                  {showModerationBadge && unreadCount === 0 && (
                    <span className="absolute top-1.5 right-1.5 block w-2 h-2 bg-red-500 rounded-full ring-2 ring-[var(--app-bg)]" title="Pendientes de moderación" />
                  )}
                </button>

                {notifOpen && isMobile && (
                  // Celu: tocar afuera cierra (fondo apenas oscuro)
                  <div
                    className="fixed inset-0 z-[9998] bg-black/25 sm:hidden"
                    aria-hidden="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      setNotifOpen(false);
                    }}
                  />
                )}
                {notifOpen && (
                  <div
                    className={`${dropBox} flex flex-col overflow-hidden sm:w-96`}
                    style={isMobile ? { top: `${dropdownTop}px`, maxHeight: "60vh" } : dropStyle("28rem")}
                  >
                    <div className="px-4 py-3 border-b border-line flex items-center justify-between">
                      <span className="text-[15px] font-semibold">Notificaciones</span>
                      {notifications.length > 0 &&
                        (confirmClear ? (
                          <span className="flex items-center gap-1.5 text-xs">
                            <span className="text-muted">¿Borrar todas?</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteAll();
                              }}
                              disabled={bulkWorking}
                              className="px-2 py-1 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50"
                            >
                              Sí
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmClear(false);
                              }}
                              className="px-2 py-1 rounded-md border border-line text-fg hover:bg-hover"
                            >
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmClear(true);
                            }}
                            disabled={bulkWorking}
                            className="p-1.5 rounded-md text-subtle hover:text-fg hover:bg-hover disabled:opacity-50 transition-colors"
                            title="Eliminar todas"
                            aria-label="Eliminar todas"
                          >
                            <Icon name="trash" className="h-4 w-4" />
                          </button>
                        ))}
                    </div>

                    <div className="min-h-0 flex-1 overflow-auto no-scrollbar overscroll-contain" style={isMobile ? undefined : { maxHeight: "22rem" }}>
                      {loading ? (
                        <div className="p-6 text-sm text-muted text-center">Cargando…</div>
                      ) : notifications.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                          <span className="mx-auto mb-3 w-11 h-11 rounded-full bg-hover flex items-center justify-center text-subtle">
                            <Icon name="inbox" className="w-5 h-5" />
                          </span>
                          <p className="text-sm text-muted">No tenés notificaciones</p>
                        </div>
                      ) : (
                        bellNotifications.map((n) => (
                          <NotificationItem
                            key={n.id}
                            notification={n}
                            onMarkRead={markRead}
                            onDelete={deleteNotification}
                            onNotificationClick={handleNotificationClick}
                          />
                        ))
                      )}
                    </div>

                    <Link
                      href="/notificaciones"
                      onClick={() => setNotifOpen(false)}
                      className="flex items-center justify-center gap-1 px-4 py-2.5 text-sm font-medium text-orange-500 hover:bg-hover border-t border-line transition-colors"
                    >
                      Ver todas <Icon name="chevronRight" className="w-4 h-4" />
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Botón login / Menú usuario */}
            {!session ? (
              <button
                onClick={() => signIn()}
                className="px-4 py-2 bg-orange-500 text-white font-semibold rounded-lg hover:bg-orange-600 transition-colors"
              >
                Iniciar sesión
              </button>
            ) : (
              <div className="relative" ref={menuRef}>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen((v) => !v);
                  }}
                  className={`flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg hover:bg-hover transition-colors ${menuOpen ? "bg-hover" : ""}`}
                  aria-expanded={menuOpen}
                >
                  <Image
                    src={session.user?.image || "/avatar-default.png"}
                    alt={session.user?.name || "Avatar"}
                    width={36}
                    height={36}
                    className="w-9 h-9 rounded-full ring-1 ring-line object-cover"
                  />
                  <span className="hidden sm:inline-block md:max-xl:hidden text-sm font-medium text-fg max-w-[10rem] truncate">{session.user?.name}</span>
                  <Icon name="chevronDown" className={`h-4 w-4 text-muted transition-transform ${menuOpen ? "rotate-180" : ""}`} />
                </button>

                {menuOpen && (
                  <div className={`${dropBox} overflow-y-auto overscroll-contain no-scrollbar sm:w-72`} style={dropStyle("calc(100vh - 100px)")}>
                    {/* Encabezado con el usuario */}
                    <div className="px-4 pt-4 pb-3 border-b border-line flex items-center gap-3">
                      <Image
                        src={session.user?.image || "/avatar-default.png"}
                        alt=""
                        width={40}
                        height={40}
                        className="w-10 h-10 rounded-full ring-1 ring-line object-cover"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{session.user?.name}</div>
                        <div className="text-xs text-muted truncate">{session.user?.email}</div>
                      </div>
                    </div>

                    <div className="p-2">
                      {carta && (
                        <Link href="/carta" onClick={() => setMenuOpen(false)} className="rf-xmas rf-xmas-on m-1.5 mb-3 flex items-center gap-3 rounded-xl px-3 py-3 text-base font-black uppercase">
                          <span className="text-3xl leading-none" aria-hidden="true">🎅</span>
                          <span>Para {carta.name}<span className="block text-xs font-bold">de Papá Noel</span></span>
                        </Link>
                      )}
                      {sections.map((sec, si) => (
                        <div key={si} className={si > 0 ? "mt-1" : ""}>
                          {sec.title && (
                            <div className={`px-3 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${sec.tone || "text-subtle"}`}>
                              {sec.title}
                            </div>
                          )}
                          {sec.items.map((it) => renderRow(it))}
                        </div>
                      ))}

                      <div className="my-2 border-t border-line" />

                      {/* Tema */}
                      <div className="px-3 pt-1 pb-2">
                        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">Tema</div>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-hover" role="radiogroup" aria-label="Tema">
                          {themeOptions.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              role="radio"
                              aria-checked={theme === o.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setTheme(o.id);
                              }}
                              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                                theme === o.id ? "bg-elev text-fg shadow-sm ring-1 ring-line" : "text-muted hover:text-fg"
                              }`}
                            >
                              <Icon name={o.icon} className="w-3.5 h-3.5" /> {o.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {renderRow(itemByHref["/ayuda"])}
                      <button
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-hover focus-visible:bg-hover outline-none transition-colors text-[14px] text-red-500"
                      >
                        <Icon name="logout" className="w-[18px] h-[18px]" /> Cerrar sesión
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Barra de atajos fijados (como la Central de vendedores de Mercado Libre) */}
        {showPinBar && (
          <div className="border-t border-line">
            <div className="max-w-7xl mx-auto h-10 px-4 sm:px-6 flex items-center gap-2">
              <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {visiblePins.map((it) =>
                  editingPins ? (
                    <div
                      key={it.href}
                      draggable
                      onDragStart={() => (dragHrefRef.current = it.href)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        movePin(dragHrefRef.current, it.href);
                        dragHrefRef.current = null;
                      }}
                      className="shrink-0 flex items-center gap-1 px-1 py-1 rounded-md bg-hover text-[13px] text-fg cursor-grab active:cursor-grabbing"
                    >
                      <Icon name="grip" className="w-3.5 h-3.5 text-subtle" />
                      <span className="whitespace-nowrap">{it.short || it.label}</span>
                      <button
                        type="button"
                        onClick={() => togglePin(it.href)}
                        aria-label={`Quitar "${it.label}"`}
                        className="ml-0.5 p-0.5 rounded text-subtle hover:text-fg"
                      >
                        <Icon name="close" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <Link
                      key={it.href}
                      href={it.href}
                      className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[13px] whitespace-nowrap transition-colors ${
                        isActive(it.href) ? "bg-orange-500/10 text-orange-500 font-semibold" : "bg-hover text-muted hover:text-fg"
                      }`}
                    >
                      <Icon name={it.icon} className="w-3.5 h-3.5" />
                      {it.short || it.label}
                      <Badge n={it.badge} />
                    </Link>
                  )
                )}
              </div>
              {editingPins ? (
                <button
                  type="button"
                  onClick={() => setEditingPins(false)}
                  className="shrink-0 flex items-center gap-1 pl-3 border-l border-line text-[13px] text-muted hover:text-fg"
                >
                  Listo <Icon name="check" className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingPins(true)}
                  aria-label="Editar atajos"
                  title="Editar atajos"
                  className="shrink-0 p-1.5 rounded-md text-subtle/50 hover:text-fg hover:bg-hover focus-visible:text-fg outline-none transition-colors"
                >
                  <Icon name="edit" className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </header>
      {/* Reserva el alto de la barra de atajos para que no tape la página */}
      {showPinBar && <div aria-hidden className="h-10" />}
    </>
  );
}

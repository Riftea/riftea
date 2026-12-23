// app/perfil/page.js
"use client";
import PushToggle from "@/components/pwa/PushToggle";
import { useEffect, useState } from "react";
import IdentityPayoutCard from "@/components/profile/IdentityPayoutCard";
import MyAlbumsCard from "@/components/albums/MyAlbumsCard";
import ImageFramer from "@/components/ui/ImageFramer";
import { shrinkImage } from "@/lib/upload-client";
import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";

export default function PerfilPage() {
  const { data: session, status, update } = useSession();
  const router = useRouter();
  const [userStats, setUserStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Estados para edición
  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingPhoto, setIsEditingPhoto] = useState(false);
  const [isEditingWhatsApp, setIsEditingWhatsApp] = useState(false);
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newWhatsApp, setNewWhatsApp] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // Aviso propio de la página (en lugar de los cuadros del navegador)
  const notify = (text, ok = false) => {
    setToast({ text, ok });
    clearTimeout(notify._t);
    notify._t = setTimeout(() => setToast(null), 3500);
  };

  const isSuperAdmin = session?.user?.role === "SUPERADMIN";

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }
    fetchUserStats();
  }, [status, router]);

  useEffect(() => {
    // Prefiere datos frescos del backend si están disponibles
    const preferredName =
      userStats?.displayName ??
      session?.user?.name ??
      "";
    const preferredWA =
      userStats?.whatsapp ??
      session?.user?.whatsapp ??
      "";

    // No pisar mientras se está editando
    if (!isEditingName) setNewDisplayName(preferredName);
    if (!isEditingWhatsApp) setNewWhatsApp(preferredWA);
  }, [session, userStats, isEditingName, isEditingWhatsApp]);

  const fetchUserStats = async () => {
    try {
      const res = await fetch("/api/users/me", { cache: "no-store" });
      if (!res.ok) throw new Error("Error al cargar datos");
      const data = await res.json();
      setUserStats(data);
      setLoading(false);
    } catch (err) {
      setError(err.message || "Error al cargar datos");
      setLoading(false);
    }
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!["image/jpeg", "image/jpg", "image/png", "image/webp", "image/avif"].includes(file.type)) {
        notify("Usá una imagen JPG, PNG o WebP");
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        notify("La imagen debe pesar menos de 10 MB");
        return;
      }
      setPhotoFile(file);
      const reader = new FileReader();
      reader.onload = (ev) => setPhotoPreview(ev.target.result);
      reader.readAsDataURL(file);
    }
  };

  // Preferimos el valor fresco del endpoint si existe
  const getLastNameChange = () =>
    userStats?.lastNameChange || session?.user?.lastNameChange || null;

  const canChangeName = () => {
    // SUPERADMIN siempre puede
    if (isSuperAdmin) return true;

    const last = getLastNameChange();
    if (!last) return true;
    const lastChange = new Date(last);
    const monthAgo = new Date();
    monthAgo.setMonth(monthAgo.getMonth() - 1);
    return lastChange < monthAgo;
  };

  const getNextNameChangeDate = () => {
    const last = getLastNameChange();
    if (!last) return null;
    const next = new Date(last);
    next.setMonth(next.getMonth() + 1);
    return next.toLocaleDateString("es-AR");
  };

  const validateWhatsApp = (phone) => {
    const cleanPhone = String(phone || "").replace(/\D/g, "");
    return cleanPhone.length >= 10 && cleanPhone.length <= 15;
  };

  // Refresco de sesión + datos para propagar el nombre actualizado a TODA la app
  const refreshEverywhere = async (patch = {}) => {
    try {
      await update(patch); // optimista
    } catch {}
    try {
      await fetch("/api/auth/session?update", { cache: "no-store" });
    } catch {}
    await fetchUserStats().catch(() => {});
    try {
      router.refresh();
    } catch {}
    try {
      window.dispatchEvent(new Event("session-updated"));
    } catch {}
  };

  const updateDisplayName = async () => {
    if (!canChangeName()) {
      notify(`Podrás cambiar tu nombre nuevamente el ${getNextNameChangeDate()}`);
      return;
    }

    const trimmed = newDisplayName.trim();
    if (trimmed.length < 2) {
      notify("El nombre debe tener al menos 2 caracteres");
      return;
    }

    setUpdateLoading(true);
    try {
      const body = {
        name: trimmed,
      };

      // Si sos SUPERADMIN, mandamos bypass para que el backend ignore el límite
      if (isSuperAdmin) {
        body.bypassLimit = true;
      }

      const res = await fetch("/api/users/me/update-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        let apiMsg = "";
        try {
          const data = await res.json();
          apiMsg = data?.error || data?.message || "";
        } catch {}
        throw new Error(apiMsg || `HTTP ${res.status}`);
      }

      await refreshEverywhere({ name: trimmed });
      setIsEditingName(false);
      notify("Nombre actualizado correctamente", true);
    } catch (err) {
      notify("Error al actualizar nombre: " + (err?.message || "desconocido"));
    } finally {
      setUpdateLoading(false);
    }
  };

  const updatePhoto = async () => {
    if (!photoFile) return;
    setUpdateLoading(true);
    try {
      // 1) Subir y optimizar con el mismo sistema que el resto del sitio
      // Las fotos del celular pesan mucho: se achican antes de subirlas
      const small = await shrinkImage(photoFile, 1200, 0.85);
      const fd = new FormData();
      fd.append("file", small);
      const up = await fetch("/api/uploads", { method: "POST", body: fd });
      const upData = await up.json().catch(() => ({}));
      if (up.status === 413) throw new Error("La foto es muy pesada. Probá con otra.");
      if (!up.ok || !upData?.ok) throw new Error(upData?.error || "No se pudo subir la imagen");

      // 2) Guardarla como foto de perfil (miniatura cuadrada de 600 px)
      const res = await fetch("/api/users/update-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: upData.thumbUrl || upData.url }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Error al actualizar foto");

      await refreshEverywhere({ image: data.imageUrl });
      setIsEditingPhoto(false);
      setPhotoFile(null);
      setPhotoPreview(null);
      notify("Foto actualizada correctamente", true);
    } catch (err) {
      notify("Error al actualizar foto: " + (err?.message || "desconocido"));
    } finally {
      setUpdateLoading(false);
    }
  };

  const updateWhatsApp = async () => {
    if (!validateWhatsApp(newWhatsApp)) {
      notify("Por favor ingresa un número de WhatsApp válido (10-15 dígitos)");
      return;
    }

    setUpdateLoading(true);
    try {
      const res = await fetch("/api/users/me/update-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp: newWhatsApp }),
      });

      if (!res.ok) {
        let apiMsg = "";
        try {
          const data = await res.json();
          apiMsg = data?.error || data?.message || "";
        } catch {}
        throw new Error(apiMsg || `HTTP ${res.status}`);
      }

      await refreshEverywhere({ whatsapp: newWhatsApp });
      setIsEditingWhatsApp(false);
      notify("WhatsApp actualizado correctamente", true);
    } catch (err) {
      notify("Error al actualizar WhatsApp: " + (err?.message || "desconocido"));
    } finally {
      setUpdateLoading(false);
    }
  };

  const bg = "min-h-screen pt-20 bg-app app-glow";
  const card = "rounded-2xl border border-line bg-card backdrop-blur-md";

  if (loading) {
    return (
      <div className={bg}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 animate-pulse space-y-6">
          <div className="h-10 w-48 bg-hover rounded" />
          <div className={`${card} h-40`} />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className={`${card} h-28`} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={bg}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center text-red-700 dark:text-red-300">Error: {error}</div>
        </div>
      </div>
    );
  }

  const user = session?.user;
  const stats = userStats || {};
  const displayName = (stats.displayName ?? user?.name) || "";
  const displayWhatsApp = stats.whatsapp ?? user?.whatsapp;
  const role = user?.role;
  const roleBadge =
    role === "SUPERADMIN"
      ? { text: "Super Admin", cls: "border-orange-400/60 bg-orange-500/15 text-orange-700 dark:text-orange-300" }
      : role === "ADMIN"
      ? { text: "Admin", cls: "border-sky-400/60 bg-sky-500/15 text-sky-700 dark:text-sky-300" }
      : { text: "Usuario", cls: "border-line bg-hover text-fg/85" };

  const statCards = [
    { value: stats.totalTickets || 0, title: "Tickets Activos", sub: "En sorteos vigentes", tile: "bg-orange-500/15 border-orange-400/40 text-orange-600 dark:text-orange-400", icon: <IconTicket /> },
    { value: stats.totalRaffles || 0, title: "Sorteos Creados", sub: "Como organizador", tile: "bg-purple-500/20 border-purple-400/40 text-purple-700 dark:text-purple-300", icon: <IconTarget /> },
    { value: stats.rafflesWon || 0, title: "Sorteos Ganados", sub: stats.rafflesWon ? "¡Felicitaciones!" : "¡Aún sin premios!", tile: "bg-amber-500/15 border-amber-400/40 text-amber-700 dark:text-amber-300", icon: <IconTrophy /> },
    // "Total invertido" es una estadística interna: solo la ven admins y superadmin
    ["ADMIN", "SUPERADMIN"].includes(String(role || "").toUpperCase())
      ? { value: `$${(stats.totalSpent || 0).toLocaleString("es-AR")}`, title: "Total Invertido", sub: "Estadística (solo admins)", tile: "bg-orange-500/15 border-orange-400/40 text-orange-700 dark:text-orange-300", icon: <IconWallet /> }
      : { value: stats.purchasesCount || 0, title: "Contenido comprado", sub: "En Mis compras", tile: "bg-emerald-500/15 border-emerald-400/40 text-emerald-700 dark:text-emerald-300", icon: <IconWallet /> },
  ];

  const smallInput = "bg-hover border border-line rounded-lg px-3 py-1.5 text-fg placeholder:text-subtle focus:outline-none focus:border-orange-400/70";
  const okBtn = "px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed";
  const cancelBtn = "px-3 py-1.5 rounded-lg bg-hover hover:bg-hover text-fg text-sm";

  return (
    <div className={bg}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* Título */}
        <h1 className="text-4xl font-bold text-fg">
          Mi Perfil<span className="text-orange-500">.</span>
        </h1>
        <nav className="mt-2 mb-8 text-sm text-muted">
          <Link href="/" className="hover:text-fg">Inicio</Link>
          <span className="mx-2">/</span>
          <span className="text-muted">Mi Perfil</span>
        </nav>

        {/* Tarjeta de perfil */}
        <section className={`${card} p-6 sm:p-7 mb-6`}>
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            {/* Foto */}
            <div className="relative shrink-0 self-center md:self-auto">
              <div className="rounded-full p-[3px] bg-gradient-to-br from-orange-400 to-orange-600 shadow-[0_0_24px_rgba(249,115,22,0.35)]">
                <Image
                  src={photoPreview || user?.image || "/avatar-default.png"}
                  alt={displayName || "Avatar"}
                  width={96}
                  height={96}
                  className="w-24 h-24 rounded-full object-cover bg-app"
                />
              </div>
              <button
                onClick={() => setIsEditingPhoto(true)}
                className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-elev border border-line text-fg shadow-sm text-xs font-medium hover:bg-hover"
              >
                <IconCamera /> Editar foto
              </button>
            </div>

            {/* Datos */}
            <div className="flex-1 min-w-0">
              {isEditingName ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    className={smallInput}
                    placeholder="Tu nombre"
                    maxLength={30}
                    autoFocus
                  />
                  <button onClick={updateDisplayName} disabled={updateLoading} className={okBtn}>
                    {updateLoading ? "..." : "Guardar"}
                  </button>
                  <button
                    onClick={() => {
                      setIsEditingName(false);
                      setNewDisplayName(displayName || "");
                    }}
                    className={cancelBtn}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl sm:text-3xl font-bold text-fg truncate">{displayName}</h2>
                  <button
                    onClick={() => setIsEditingName(true)}
                    disabled={!canChangeName()}
                    className="text-muted hover:text-fg disabled:text-subtle/50 disabled:cursor-not-allowed"
                    title={!canChangeName() && !isSuperAdmin ? `Podrás cambiar tu nombre el ${getNextNameChangeDate()}` : "Editar nombre"}
                    aria-label="Editar nombre"
                  >
                    <IconPencil />
                  </button>
                </div>
              )}
              {!isSuperAdmin && !canChangeName() && (
                <p className="text-amber-300/80 text-xs mt-1">Próximo cambio disponible: {getNextNameChangeDate()}</p>
              )}

              <p className="text-muted mt-1.5 truncate">{user?.email}</p>

              {/* WhatsApp */}
              <div className="mt-2">
                {isEditingWhatsApp ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="tel"
                      value={newWhatsApp}
                      onChange={(e) => setNewWhatsApp(e.target.value)}
                      className={smallInput}
                      placeholder="+54 9 11 1234-5678"
                      autoFocus
                    />
                    <button onClick={updateWhatsApp} disabled={updateLoading} className={okBtn}>
                      {updateLoading ? "..." : "Guardar"}
                    </button>
                    <button
                      onClick={() => {
                        setIsEditingWhatsApp(false);
                        setNewWhatsApp(displayWhatsApp || "");
                      }}
                      className={cancelBtn}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="flex items-center gap-1.5 text-muted">
                      <IconPhone /> {displayWhatsApp || "Sin WhatsApp configurado"}
                    </span>
                    <button onClick={() => setIsEditingWhatsApp(true)} className="text-orange-600 dark:text-orange-400 hover:text-orange-800 dark:hover:text-orange-300 font-medium">
                      {displayWhatsApp ? "Cambiar WhatsApp" : "+ Configurar WhatsApp"}
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold ${roleBadge.cls}`}>
                  <IconBolt /> {roleBadge.text}
                </span>
                <span className="text-subtle">
                  Miembro desde: {new Date(stats.createdAt || Date.now()).toLocaleDateString("es-AR")}
                </span>
              </div>
            </div>

            {/* Acciones */}
            <div className="flex gap-3 md:self-center">
              <button
                onClick={() => setIsEditingName(true)}
                disabled={!canChangeName()}
                className="flex-1 md:flex-none px-4 py-2 rounded-lg border border-line bg-hover hover:bg-black/10 dark:hover:bg-white/[0.12] text-fg font-medium disabled:opacity-40"
              >
                Editar Perfil
              </button>
              <button
                onClick={() => signOut({ callbackUrl: "/" })}
                className="flex-1 md:flex-none px-4 py-2 rounded-lg border border-line bg-hover hover:bg-black/10 dark:hover:bg-white/[0.12] text-fg font-medium"
              >
                Cerrar Sesión
              </button>
            </div>
          </div>
        </section>

        {/* 📲 Avisos al celu */}
        <div className="mb-8 rounded-3xl border border-line bg-card p-5 sm:p-6">
          <h3 className="text-lg font-bold text-fg">🔔 Avisos al celu</h3>
          <p className="mt-1 mb-3 text-sm text-muted">
            Te avisamos cuando ganás, cuando se sortea algo en lo que participás, cuando te compran o te llega un ticket.
            Se activa en cada celu o navegador por separado.
          </p>
          <PushToggle />
        </div>

        {/* Estadísticas */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {statCards.map((c) => (
            <div key={c.title} className={`${card} p-5`}>
              <div className="flex items-center gap-3 mb-3">
                <span className={`w-11 h-11 rounded-xl border flex items-center justify-center ${c.tile}`}>{c.icon}</span>
                <span className="text-2xl sm:text-3xl font-bold text-fg truncate">{c.value}</span>
              </div>
              <div className="text-fg font-semibold">{c.title}</div>
              <div className="text-subtle text-sm">{c.sub}</div>
            </div>
          ))}
        </div>

        <div className="mb-6">
          <IdentityPayoutCard />
        </div>

        {/* Actividad Reciente */}
        <MyAlbumsCard className={`${card} p-6 sm:p-7 mb-6`} />

        <section className={`${card} p-6 sm:p-7`}>
          <h3 className="text-xl sm:text-2xl font-bold text-fg mb-5">Actividad reciente</h3>
          {stats.recentActivity?.length ? (
            <div className="space-y-3">
              {stats.recentActivity.map((activity, index) => (
                <div key={index} className="flex items-center justify-between gap-4 p-4 rounded-xl bg-card border border-line">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="text-2xl">{activity.icon}</div>
                    <div className="min-w-0">
                      <p className="text-fg font-medium">{activity.title}</p>
                      <p className="text-muted text-sm sm:truncate">{activity.description}</p>
                    </div>
                  </div>
                  <div className="text-subtle text-sm shrink-0">{new Date(activity.date).toLocaleDateString("es-AR")}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center py-6 text-subtle">No hay actividad reciente</p>
          )}
        </section>

        {/* Accesos rápidos */}
        <div className="mt-6 flex flex-wrap gap-3">
          <button onClick={() => router.push("/mis-tickets")} className="px-5 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold">
            Ver Mis Tickets
          </button>
          <button onClick={() => router.push("/mis-sorteos")} className="px-5 py-2.5 rounded-lg border border-line bg-hover hover:bg-black/10 dark:hover:bg-white/[0.12] text-fg font-medium">
            Ver Mis Sorteos
          </button>
          {(role === "ADMIN" || role === "SUPERADMIN") && (
            <button onClick={() => router.push("/admin/crear-sorteo")} className="px-5 py-2.5 rounded-lg border border-line bg-hover hover:bg-black/10 dark:hover:bg-white/[0.12] text-fg font-medium">
              Crear Nuevo Sorteo
            </button>
          )}
        </div>
      </div>

      {/* Cambiar foto */}
      {isEditingPhoto && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-line bg-elev p-6 text-fg">
            <h3 className="text-xl font-bold text-fg mb-5">Cambiar foto</h3>
            <ImageFramer
              aspect={1}
              round
              fileName="perfil.webp"
              label="Tu foto"
              maxWidthClass="max-w-[16rem]"
              initialUrl=""
              onChange={(f) => {
                setPhotoFile(f || null);
                setPhotoPreview(f ? URL.createObjectURL(f) : null);
              }}
            />
            <p className="mt-3 text-xs text-muted text-center">
              Tocá para elegir, soltá una imagen o pegala con Ctrl+V. Arrastrala para encuadrar.
            </p>
            <div className="flex gap-3 mt-6">
              <button onClick={updatePhoto} disabled={!photoFile || updateLoading} className="flex-1 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed">
                {updateLoading ? "Subiendo..." : "Guardar"}
              </button>
              <button
                onClick={() => {
                  setIsEditingPhoto(false);
                  setPhotoFile(null);
                  setPhotoPreview(null);
                }}
                className="flex-1 py-2.5 rounded-lg bg-hover hover:bg-hover text-fg"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Aviso */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg shadow-xl text-sm font-medium ${
            toast.ok ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

/* ===== Íconos (trazo, heredan el color) ===== */
const svg = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
function IconTicket() {
  return (<svg {...svg}><path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 1 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" /><path d="M14 5v14" strokeDasharray="2 2" /></svg>);
}
function IconTarget() {
  return (<svg {...svg}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></svg>);
}
function IconTrophy() {
  return (<svg {...svg}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M16 5h3a2 2 0 0 1-2 4h-1M8 5H5a2 2 0 0 0 2 4h1" /><path d="M12 13v4M9 20h6M10 17h4" /></svg>);
}
function IconWallet() {
  return (<svg {...svg}><path d="M4 7a2 2 0 0 1 2-2h11v4" /><rect x="4" y="9" width="16" height="10" rx="2" /><circle cx="16" cy="14" r="1" /></svg>);
}
function IconCamera() {
  return (<svg {...svg} width={14} height={14}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>);
}
function IconPencil() {
  return (<svg {...svg} width={18} height={18}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" /></svg>);
}
function IconPhone() {
  return (<svg {...svg} width={16} height={16}><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></svg>);
}
function IconBolt() {
  return (<svg {...svg} width={14} height={14} fill="currentColor" stroke="none"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>);
}

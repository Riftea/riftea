// Ayudas de presentación de notificaciones (campana y /notificaciones)

export function isModerationNotification(n) {
  // Marcá como "moderación" si el backend ya manda type, o por heurística en title/message
  const t = String(n?.type || "").toLowerCase();
  if (t.includes("publish") || t.includes("pending") || t.includes("approval")) return true;
  const title = String(n?.title || "").toLowerCase();
  const msg = String(n?.message || "").toLowerCase();
  return (
    title.includes("publicación") ||
    title.includes("pendiente") ||
    title.includes("aprobar") ||
    title.includes("activar") ||
    msg.includes("publicación") ||
    msg.includes("pendiente") ||
    msg.includes("aprobar") ||
    msg.includes("activar")
  );
}

// Extrae un id de rifa desde varias posibles ubicaciones
function getRaffleIdFrom(n) {
  const targets = (n && typeof n.targets === "object" && n.targets) || {};
  return (
    n?.raffleId ||
    targets?.raffleId ||
    targets?.raffle?.id ||
    n?.targetId ||
    targets?.id ||
    null
  );
}

function getSlugFrom(n) {
  const targets = (n && typeof n.targets === "object" && n.targets) || {};
  return n?.slug || targets?.slug || null;
}

// 👇 NUEVO: extrae ticketId desde varios posibles lugares
function getTicketIdFrom(n) {
  const targets = (n && typeof n.targets === "object" && n.targets) || {};
  return (
    n?.ticketId ||
    targets?.ticketId ||
    targets?.ticket_id ||
    targets?.ticketID ||
    null
  );
}

/**
 * Ruteo “fino”:
 *  1) Si viene actionUrl desde backend, se usa tal cual.
 *  2) Se prioriza subtype (ej: TICKET_GIFT_RECEIVED, PURCHASE_CONFIRMED).
 *  3) Heurística: si detectamos evento de "ticket" (por ticketId o texto), vamos a /mis-tickets.
 *  4) Tipos macro como fallback.
 *  5) Fallback final seguro.
 */
export function routeForNotification(n, { isAdmin, isSuper }) {
  // 1) actionUrl directa del backend
  if (n?.actionUrl) return n.actionUrl;

  const subtype = String(n?.subtype || "").toUpperCase();
  const type = String(n?.type || "").toUpperCase();
  const raffleId = getRaffleIdFrom(n);
  const ticketId = getTicketIdFrom(n);
  const slug = getSlugFrom(n);

  const title = String(n?.title || "").toLowerCase();
  const message = String(n?.message || "").toLowerCase();

  // Heurísticas de intención
  const isTicketEvent =
    !!ticketId ||
    subtype.includes("TICKET") ||
    subtype.includes("GIFT") ||
    type.includes("PURCHASE") ||
    type.includes("TICKET") ||
    title.includes("ticket") ||
    message.includes("ticket") ||
    title.includes("regalo") ||
    message.includes("regalo") ||
    title.includes("obsequio") ||
    message.includes("obsequio");

  // 2) Subtypes que definen destino claro (sin 404)
  switch (subtype) {
    case "TICKET_GIFT_RECEIVED":
    case "PURCHASE_CONFIRMED":
    case "PURCHASE_APPROVED":
    case "TICKET_PURCHASED":
    case "PURCHASE_CONFIRMATION":
      return "/mis-tickets";

    case "YOU_WON":
    case "WINNER_NOTIFICATION":
      return raffleId ? `/sorteo/${raffleId}` : "/mis-tickets";

    case "STARTING_SOON":
    case "FOLLOWED_NEW_RAFFLE":
      return raffleId ? `/sorteo/${raffleId}` : "/sorteos";

    case "PUBLICACION_PENDIENTE":
    case "APPROVAL_REQUIRED":
    case "NEEDS_APPROVAL":
      if (isAdmin || isSuper) {
        return raffleId
          ? `/admin/publicaciones-pendientes?raffleId=${raffleId}`
          : "/admin/publicaciones-pendientes";
      }
      return "/";
    default:
      break;
  }

  // 3) Heurística fuerte: cualquier evento de ticket → Mis tickets
  if (isTicketEvent) {
    return "/mis-tickets";
  }

  // 4) Tipos “macro” (compatibilidad)
  switch (type) {
    case "RAFFLE_CREATED":
    case "CREATED_PUBLICATION":
    case "PUBLICACION_CREADA":
      // En creación solemos querer ir a mis sorteos o a la rifa si existe id
      return raffleId ? `/sorteo/${raffleId}` : "/mis-sorteos";

    case "NEW_PARTICIPANT":
    case "USER_JOINED":
      // Actividad de rifa: llevamos a la rifa
      return raffleId ? `/sorteo/${raffleId}` : "/ventas";

    case "TICKET_PURCHASED":
    case "PURCHASE_CONFIRMATION":
      // ✅ Tickets y compras llevan a "Mis Tickets"
      return "/mis-tickets";

    case "YOU_WON":
    case "RAFFLE_WINNER":
    case "WINNER":
    case "GANASTE":
      return raffleId ? `/sorteo/${raffleId}` : "/mis-tickets";

    case "STARTING_SOON":
    case "PROXIMO_SORTEO":
      return raffleId ? `/sorteo/${raffleId}` : "/sorteos";

    case "APPROVAL_REQUIRED":
    case "NEEDS_APPROVAL":
    case "PUBLICACION_PENDIENTE":
      if (isAdmin || isSuper) {
        return raffleId
          ? `/admin/publicaciones-pendientes?raffleId=${raffleId}`
          : "/admin/publicaciones-pendientes";
      }
      return "/";
    default:
      break;
  }

  // 5) Fallbacks seguros:
  if (raffleId) return `/sorteo/${raffleId}`;
  if (slug) return `/sorteo/${slug}`;
  if (isModerationNotification(n) && (isAdmin || isSuper)) {
    return "/admin/publicaciones-pendientes";
  }
  return "/notificaciones";
}

/* 🎅 Aviso de Papá Noel: rojo y verde titilando (clases en globals.css) */
export const isXmas = (n) => n?.subtype === "CARTA_REGALO";
// Abrir la campanita marca todo como leído: por eso sigue titilando 3 días igual
export const xmasClass = (n) =>
  isXmas(n) ? (!n.read || Date.now() - new Date(n.createdAt).getTime() < 3 * 86400000 ? "rf-xmas rf-xmas-on" : "rf-xmas") : "";

/* Tipo de notificación → ícono y color */
export function notificationKind(n) {
  const t = `${n?.type || ""} ${n?.subtype || ""} ${n?.title || ""}`.toLowerCase();
  if (/won|winner|ganaste|premio/.test(t)) return { icon: "award", tone: "bg-amber-500/15 text-amber-500" };
  if (/gift|regalo|obsequio/.test(t)) return { icon: "gift", tone: "bg-pink-500/15 text-pink-500" };
  if (/ticket|purchase|compra/.test(t)) return { icon: "ticket", tone: "bg-orange-500/15 text-orange-500" };
  if (/pend|approval|aprob|publica/.test(t)) return { icon: "clock", tone: "bg-sky-500/15 text-sky-500" };
  if (/login|hola/.test(t)) return { icon: "user", tone: "bg-violet-500/15 text-violet-500" };
  return { icon: "bell", tone: "bg-hover text-muted" };
}

/* "hace 5 min", "ayer", "12/11" */
export function timeAgo(date) {
  const d = new Date(date);
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return "recién";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  if (s < 172800) return "ayer";
  if (s < 604800) return `hace ${Math.floor(s / 86400)} días`;
  return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}


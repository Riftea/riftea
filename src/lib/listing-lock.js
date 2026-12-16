// "Aprobado sin listar": un admin aprueba la publicación pero la deja fuera de los listados
// (solo se entra con el link o el QR). Columna propia: listingLocked (raffles y products).
// Mientras esté marcada, el dueño no puede volver a listarla.

export function isAdminUnlisted(x) {
  return !!x && x.listingStatus === "APPROVED" && x.listingLocked === true;
}

// Motivo para el dueño (se guarda limpio en listingReason)
export function unlistedNote(reason) {
  return typeof reason === "string" ? reason.trim() : "";
}

export function makeUnlistedReason(note) {
  const n = String(note || "").trim().slice(0, 450);
  return n || null;
}

// Filtros Prisma para el panel de moderación
export const WHERE_ADMIN_UNLISTED = { listingStatus: "APPROVED", listingLocked: true };
export const WHERE_APPROVED_LISTABLE = { listingStatus: "APPROVED", listingLocked: false };

// Motivos predefinidos (los ve el dueño)
export const UNLISTED_REASONS = [
  "Producto usado",
  "Calidad media o poco atractivo para el listado",
  "Imagen de baja calidad",
  "Premio de poco valor para el listado",
];

export const LOCKED_MSG =
  "Un administrador dejó esta publicación sin listar. Se puede entrar con el link o el QR, pero no puede volver a aparecer en los listados.";

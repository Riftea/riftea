// "Aprobado sin listar": un admin aprueba la publicación pero la deja fuera de los listados
// (solo se entra con el link o el QR). Lo marcamos en listingReason con una etiqueta fija,
// así no hace falta migración. Mientras tenga la etiqueta, el dueño no puede volver a listarla.
export const UNLISTED_TAG = "[SIN_LISTAR]";

export function isAdminUnlisted(x) {
  return (
    !!x &&
    x.listingStatus === "APPROVED" &&
    typeof x.listingReason === "string" &&
    x.listingReason.startsWith(UNLISTED_TAG)
  );
}

// Texto del motivo sin la etiqueta (para mostrarle al dueño)
export function unlistedNote(reason) {
  if (typeof reason !== "string" || !reason.startsWith(UNLISTED_TAG)) return "";
  return reason.slice(UNLISTED_TAG.length).trim();
}

export function makeUnlistedReason(note) {
  const n = String(note || "").trim().slice(0, 450);
  return n ? `${UNLISTED_TAG} ${n}` : UNLISTED_TAG;
}

// Filtros Prisma para el panel de moderación
export const WHERE_ADMIN_UNLISTED = { listingStatus: "APPROVED", listingReason: { startsWith: UNLISTED_TAG } };
export const WHERE_APPROVED_LISTABLE = {
  listingStatus: "APPROVED",
  OR: [{ listingReason: null }, { NOT: { listingReason: { startsWith: UNLISTED_TAG } } }],
};

// Motivos predefinidos (los ve el dueño)
export const UNLISTED_REASONS = [
  "Producto usado",
  "Calidad media o poco atractivo para el listado",
  "Imagen de baja calidad",
  "Premio de poco valor para el listado",
];

export const LOCKED_MSG =
  "Un administrador dejó esta publicación sin listar. Se puede entrar con el link o el QR, pero no puede volver a aparecer en los listados.";

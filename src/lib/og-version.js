// Versión corta de la tapa para la URL de la imagen al compartir (?v=): si cambia la tapa, cambia la URL
// y las redes no muestran la vieja. La usan el servidor (metadata) y el botón Compartir (precalentar).
export function ogVersion(coverUrl) {
  const s = String(coverUrl || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const raffleOgPath = (id, imageUrl) => `/sorteo/${id}/og?v=${ogVersion(imageUrl)}`;
export const productOgPath = (id, coverUrl) => `/marketplace/${id}/og?v=${ogVersion(coverUrl)}`;

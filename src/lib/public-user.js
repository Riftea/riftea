// src/lib/public-user.js
// Cómo se muestra un participante en páginas públicas (ranking, participantes, ganador).
//
// - Nombre: el que el usuario eligió en su perfil (único). Si nunca lo cambió,
//   el nombre viene de Google (nombre real), así que se muestra un alias
//   automático y estable: "Jugador 3F9A".
// - Foto: nunca la de Google (es su cara). Solo una foto subida en Riftea.
// - Nunca email ni teléfono.

import crypto from "node:crypto";

export const PUBLIC_USER_SELECT = { id: true, name: true, image: true, lastNameChange: true };

export function autoAlias(userId) {
  const h = crypto.createHash("sha256").update(`riftea-alias|${userId}`).digest("hex");
  return `Jugador ${h.slice(0, 4).toUpperCase()}`;
}

export function publicName(user) {
  if (!user?.id) return "Participante";
  const chosen = user.lastNameChange && String(user.name || "").trim();
  return chosen || autoAlias(user.id);
}

export function publicImage(image) {
  if (!image) return null;
  return /googleusercontent\.com|ggpht\.com/i.test(String(image)) ? null : image;
}

export function toPublicUser(user) {
  if (!user) return null;
  return { id: user.id, name: publicName(user), image: publicImage(user.image) };
}

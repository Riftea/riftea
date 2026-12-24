// Capturas de juegos ("Así se juega"): se muestran en la página del juego antes de comprarlo.
// Se guardan en Settings (game_shots:<productId>) para no tocar la base.
// Si un juego no tiene capturas subidas, usa las que sacó el equipo (public/capturas).
export const MAX_SHOTS = 4;

const STATIC = {
  cmxu27kay0001lb08om0jecik: 2, // Potrero
  cmxvhgjw60001le07p2xf4jxx: 2, // Encontrá a Tiketito
  cmxtoip7g0001l008en6llef0: 2, // Pío Pop
  cmxzbumix0009jm08mxhtoe9c: 2, // Piedra, papel o Tiketito
  cmxuf67d00001l2085p96djmk: 2, // Vía Negra
  cmxty2ez10001kz08l0otnfdl: 2, // Chapa Brava
  cmxvf4cvm0001lb08cm9co34q: 1, // Rift Rush (solo portada: el juego usa 3D)
};

export const staticShots = (id) => Array.from({ length: STATIC[id] || 0 }, (_, i) => `/capturas/${id}-${i + 1}.webp`);

const SHOT_LOCAL = /^\/(uploads|capturas)\/[A-Za-z0-9_-]+\.webp$/;
const SHOT_BLOB = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/uploads\/[0-9a-f]{32}\/[0-9a-f]{32}(-[A-Za-z0-9]+)?\.webp$/;
export const isShotUrl = (u) => SHOT_LOCAL.test(String(u || "")) || SHOT_BLOB.test(String(u || ""));

/** Limpia la lista que manda el formulario. null = sin cambios válidos. */
export function cleanShots(input) {
  if (input == null) return { value: [] };
  if (!Array.isArray(input)) return { error: "Capturas inválidas." };
  if (input.length > MAX_SHOTS) return { error: `Máximo ${MAX_SHOTS} capturas.` };
  const out = [];
  for (const u of input) {
    if (!isShotUrl(u)) return { error: "Captura inválida: volvé a subirla." };
    if (!out.includes(u)) out.push(u);
  }
  return { value: out };
}

// src/lib/product-catalog.js
// Tipos y categorías de contenido digital (se usan en publicar, marketplace y explorar).

export const PRODUCT_TYPES = [
  { value: "PDF_COURSE", short: "Curso PDF", label: "Curso en PDF", icon: "📘", shape: "book" },
  { value: "KIDS_BOOK", short: "Libro infantil", label: "Libro interactivo para chicos", icon: "🧸", shape: "book" },
  { value: "EBOOK", short: "Ebook", label: "Libro / ebook", icon: "📖", shape: "book" },
  { value: "VIDEO_COURSE", short: "Video", label: "Curso en video", icon: "🎬", shape: "poster" },
  { value: "TEMPLATE", short: "Plantillas", label: "Plantillas", icon: "🧩", shape: "poster" },
  { value: "PHOTO", short: "Imágenes", label: "Fondos e imágenes", icon: "🖼️", shape: "poster" },
  { value: "AUDIO", short: "Audio", label: "Audio / música", icon: "🎧", shape: "poster" },
  { value: "GAME", short: "Juego", label: "Juego para jugar en Riftea", icon: "🎮", shape: "poster", adminOnly: true },
  { value: "FILE", short: "Archivo", label: "Otro archivo", icon: "📦", shape: "poster" },
];

// Juegos: un archivo .html que corre dentro de Riftea en un recuadro aislado.
// Por ahora solo los publica el equipo de Riftea (es código que se ejecuta en el navegador).
export const ADMIN_ONLY_TYPES = ["GAME"];
export const isGamePath = (p) => /\.html?$/i.test(String(p || ""));

export const CATEGORIES = [
  { value: "infantil", label: "Infantil y actividades" },
  { value: "educacion", label: "Educación" },
  { value: "negocios", label: "Negocios e ingresos" },
  { value: "cocina", label: "Cocina" },
  { value: "salud", label: "Salud y bienestar" },
  { value: "arte", label: "Arte y diseño" },
  { value: "tecnologia", label: "Tecnología" },
  { value: "hogar", label: "Hogar y oficios" },
  { value: "entretenimiento", label: "Entretenimiento" },
  { value: "otros", label: "Otros" },
];

// Juegos e imágenes tienen su propia lista: la "categoría" dice qué tipo de juego o de imagen es
export const GAME_GENRES = [
  { value: "juego-puzzle", label: "Puzzle" },
  { value: "juego-accion", label: "Acción" },
  { value: "juego-aventura", label: "Aventura" },
  { value: "juego-plataformas", label: "Plataformas" },
  { value: "juego-carreras", label: "Carreras" },
  { value: "juego-deportes", label: "Deportes" },
  { value: "juego-arcade", label: "Arcade" },
  { value: "juego-disparos", label: "Disparos" },
  { value: "juego-busqueda", label: "Buscar y encontrar" },
  { value: "juego-estrategia", label: "Estrategia" },
  { value: "juego-educativo", label: "Educativo" },
  { value: "juego-terror", label: "Terror" },
  { value: "juego-casual", label: "Casual" },
];
export const IMAGE_KINDS = [
  { value: "img-fondos", label: "Fondos de pantalla" },
  { value: "img-ilustraciones", label: "Ilustraciones" },
  { value: "img-fotos", label: "Fotografías" },
  { value: "img-laminas", label: "Láminas para imprimir" },
  { value: "img-colorear", label: "Para colorear" },
  { value: "img-stickers", label: "Stickers" },
  { value: "img-iconos", label: "Íconos y recursos" },
];
const SPECIAL_CATS = { GAME: GAME_GENRES, PHOTO: IMAGE_KINDS };
/** Lista de categorías para un tipo de contenido. */
export const categoriesFor = (type) => SPECIAL_CATS[String(type || "").toUpperCase()] || CATEGORIES;
/** Nombre del selector: "Tipo de juego", "Tipo de imágenes" o "Categoría". */
export const categoryFieldLabel = (type) =>
  ({ GAME: "Tipo de juego", PHOTO: "Tipo de imágenes" })[String(type || "").toUpperCase()] || "Categoría";
/** ¿La categoría corresponde a ese tipo? */
export const isCategoryForType = (cat, type) => categoriesFor(type).some((c) => c.value === cat);

// Clasificación por edad (obligatoria al publicar). Las franjas chicas son para contenido infantil.
// Sin +18: Riftea no publica contenido para adultos.
export const AGE_OPTIONS = [
  { value: "ATP", label: "Apto para todo público", short: "ATP" },
  { value: "0-3", label: "Chicos de 0 a 3 años", short: "0-3 años" },
  { value: "4-6", label: "Chicos de 4 a 6 años", short: "4-6 años" },
  { value: "7-9", label: "Chicos de 7 a 9 años", short: "7-9 años" },
  { value: "10-12", label: "Chicos de 10 a 12 años", short: "10-12 años" },
  { value: "7+", label: "Mayores de 7", short: "+7" },
  { value: "10+", label: "Mayores de 10", short: "+10" },
  { value: "13+", label: "Mayores de 13", short: "+13" },
  { value: "16+", label: "Mayores de 16", short: "+16" },
];
export const AGE_RANGES = AGE_OPTIONS.map((a) => a.value);
const AGE_MAP = Object.fromEntries(AGE_OPTIONS.map((a) => [a.value, a]));
export const ageInfo = (v) => AGE_MAP[String(v || "")] || null;

const TYPE_MAP = Object.fromEntries(PRODUCT_TYPES.map((t) => [t.value, t]));
const CAT_MAP = Object.fromEntries([...CATEGORIES, ...GAME_GENRES, ...IMAGE_KINDS].map((c) => [c.value, c]));

export const typeInfo = (v) =>
  TYPE_MAP[String(v || "").toUpperCase()] ||
  (String(v || "").toUpperCase() === "COURSE" ? TYPE_MAP.PDF_COURSE : { value: v, label: "Contenido", icon: "📦", shape: "poster" });
export const categoryLabel = (v) => CAT_MAP[v]?.label || null;
/** Etiqueta corta para tarjetas: el tipo de juego/imagen si lo tiene ("Puzzle"), si no el tipo ("Ebook"). */
export const kindLabel = (p) => {
  const t = String(p?.type || "").toUpperCase();
  if (SPECIAL_CATS[t] && isCategoryForType(p?.category, t)) return categoryLabel(p.category);
  const info = typeInfo(t);
  return info.short || info.label;
};
const LEGACY_TYPES = new Set(["COURSE"]); // productos viejos
export const isValidType = (v) => !!TYPE_MAP[String(v || "").toUpperCase()] || LEGACY_TYPES.has(String(v || "").toUpperCase());
export const isValidCategory = (v) => !!CAT_MAP[v];

/** Colores estables por título para las tapas sin imagen. */
export function coverGradient(seed = "") {
  const palettes = [
    ["#7c3aed", "#db2777"],
    ["#0ea5e9", "#22c55e"],
    ["#f59e0b", "#ef4444"],
    ["#14b8a6", "#6366f1"],
    ["#e11d48", "#f97316"],
    ["#2563eb", "#9333ea"],
  ];
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [a, b] = palettes[h % palettes.length];
  return `linear-gradient(160deg, ${a}, ${b})`;
}

// ===== Vistas previas públicas (packs de fondos) =====
// Solo se aceptan imágenes subidas por /api/uploads (disco local o Vercel Blob), máximo 60.
const PREVIEW_LOCAL = /^\/uploads\/[0-9a-f]{32}(_thumb)?\.webp$/;
const PREVIEW_BLOB = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/uploads\/[0-9a-f]{32}\/[0-9a-f]{32}(_thumb)?(-[A-Za-z0-9]+)?\.webp$/;
export const MAX_PREVIEWS = 20;

/** Valida y limpia [{ url, blurred }]. Devuelve { value } o { error }. null/[] → sin vistas previas. */
/** true si la URL es una imagen pública subida por Riftea (/api/uploads) */
export function isRifteaPublicImage(url) {
  const u = String(url || "");
  return PREVIEW_LOCAL.test(u) || PREVIEW_BLOB.test(u);
}

export function sanitizePreviews(input) {
  if (input == null) return { value: null };
  if (!Array.isArray(input)) return { error: "Vistas previas inválidas." };
  if (input.length > MAX_PREVIEWS) return { error: `Máximo ${MAX_PREVIEWS} imágenes por pack.` };
  const out = [];
  for (const it of input) {
    const url = String(it?.url || "");
    if (!PREVIEW_LOCAL.test(url) && !PREVIEW_BLOB.test(url)) return { error: "Vista previa inválida: volvé a subir las imágenes." };
    out.push({ url, blurred: Boolean(it?.blurred) });
  }
  return { value: out.length ? out : null };
}

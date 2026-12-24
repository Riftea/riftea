// Álbumes que arma Riftea (ilustraciones en public/figuritas/<slug>). Se crean con un botón del superadmin.
export const SEED_ALBUMS = {
  "riftea-arcade": {
    title: "Riftea Arcade",
    description: "Los personajes y objetos de los juegos de Riftea: Potrero, Pío Pop, Tiketito, Chapa Brava, Vía Negra y más. 30 figuritas para completar.",
    stickers: [
    { title: "Pelota de potrero", game: "Potrero", rarity: "COMMON", file: "01" },
    { title: "La 10", game: "Potrero", rarity: "COMMON", file: "02" },
    { title: "Guantes del arquero", game: "Potrero", rarity: "COMMON", file: "03" },
    { title: "El arco de ladrillos", game: "Potrero", rarity: "COMMON", file: "04" },
    { title: "El perro del barrio", game: "Potrero", rarity: "RARE", file: "05" },
    { title: "Copa del barrio", game: "Potrero", rarity: "LEGENDARY", file: "06" },
    { title: "Botín naranja", game: "Potrero", rarity: "COMMON", file: "07" },
    { title: "Pío", game: "Pío Pop", rarity: "RARE", file: "08" },
    { title: "Huevito", game: "Pío Pop", rarity: "COMMON", file: "09" },
    { title: "Llave dorada", game: "Pío Pop", rarity: "COMMON", file: "10" },
    { title: "Gusano +5", game: "Pío Pop", rarity: "COMMON", file: "11" },
    { title: "Rayo", game: "Pío Pop", rarity: "COMMON", file: "12" },
    { title: "Tiketito", game: "Encontrá a Tiketito", rarity: "LEGENDARY", file: "13" },
    { title: "La lupa", game: "Encontrá a Tiketito", rarity: "COMMON", file: "14" },
    { title: "Estrellita", game: "Encontrá a Tiketito", rarity: "COMMON", file: "15" },
    { title: "Moneda de oro", game: "Pío Pop", rarity: "COMMON", file: "16" },
    { title: "Cascote", game: "Piedra, papel o Tiketito", rarity: "RARE", file: "17" },
    { title: "Tijera", game: "Piedra, papel o Tiketito", rarity: "COMMON", file: "18" },
    { title: "Papel", game: "Piedra, papel o Tiketito", rarity: "COMMON", file: "19" },
    { title: "El Peugeot", game: "Chapa Brava", rarity: "RARE", file: "20" },
    { title: "El bate", game: "Chapa Brava", rarity: "COMMON", file: "21" },
    { title: "Nudillos", game: "Chapa Brava", rarity: "COMMON", file: "22" },
    { title: "Puño", game: "Chapa Brava", rarity: "COMMON", file: "23" },
    { title: "Lata 94", game: "Vía Negra", rarity: "COMMON", file: "24" },
    { title: "Tren pintado", game: "Vía Negra", rarity: "RARE", file: "25" },
    { title: "Tag", game: "Vía Negra", rarity: "COMMON", file: "26" },
    { title: "Manchita", game: "Vía Negra", rarity: "COMMON", file: "27" },
    { title: "Auto neón", game: "Rift Rush", rarity: "RARE", file: "28" },
    { title: "Nitro", game: "Rift Rush", rarity: "COMMON", file: "29" },
    { title: "La gema perdida", game: "Jack Rush", rarity: "LEGENDARY", file: "30" },
    ],
  },
};

export const seedAlbumPayload = (slug, origin = "https://www.riftea.com") => {
  const a = SEED_ALBUMS[slug];
  if (!a) return null;
  const base = `${origin}/figuritas/${slug}`;
  return {
    title: a.title,
    description: a.description,
    coverUrl: `${base}/${a.stickers.find((s) => s.rarity === "LEGENDARY")?.file || a.stickers[0].file}.webp`,
    stickers: a.stickers.map((s) => ({ title: s.title, rarity: s.rarity, imageUrl: `${base}/${s.file}.webp`, thumbUrl: `${base}/${s.file}_t.webp` })),
  };
};

// Arte de tapa (y de los sobres) de los álbumes oficiales
const ALBUM_ART = { "Riftea Arcade": "/figuritas/riftea-arcade/tapa" };
export const albumArt = (title, thumb = false) => (ALBUM_ART[title] ? `${ALBUM_ART[title]}${thumb ? "_t" : ""}.webp` : null);
// Sobre ilustrado (la línea para rasgar está al 8,6% de la altura)
const PACK_ART = { "Riftea Arcade": "/figuritas/riftea-arcade/sobre" };
export const packArt = (title, thumb = false) => (PACK_ART[title] ? `${PACK_ART[title]}${thumb ? "_t" : ""}.webp` : null);

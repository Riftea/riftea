// Álbumes de figuritas: sobres que se ganan jugando y figuritas que salen al azar según su rareza.
import crypto from "node:crypto";
import prisma from "@/lib/prisma";
import { maybeScratch } from "@/lib/prize-code.server";

export const PACK_SIZE = 3; // figuritas por sobre
export const ALBUM_MIN = 6;
export const ALBUM_MAX = 60;
export const RARITIES = ["COMMON", "RARE", "LEGENDARY"];
// Chance de cada lugar del sobre (si el álbum no tiene de alguna rareza, se reparte entre las otras)
const WEIGHTS = { COMMON: 75, RARE: 21, LEGENDARY: 4 };

// Límites para que los sobres no se puedan sacar sin fin (los juegos corren en el celu y se pueden trucar)
export const LIMITS = { gamePerGamePerDay: 1, gamePerDay: 3, duelPerDay: 3 };

const AR_OFFSET_MS = 3 * 3600 * 1000;
export const arDay = (t = Date.now()) => new Date(t - AR_OFFSET_MS).toISOString().slice(0, 10);
const dayStart = () => new Date(Date.parse(arDay() + "T00:00:00Z") + AR_OFFSET_MS);

/** Da un sobre. Si ya se dio por lo mismo (sourceRef) o se pasó el límite del día, no da nada. */
export async function grantPack(userId, source, sourceRef, { reason = "" } = {}) {
  if (!userId) return { granted: false };
  const today = await prisma.stickerPack.count({ where: { userId, source, createdAt: { gte: dayStart() } } });
  const cap = source === "duel" ? LIMITS.duelPerDay : source === "game" ? LIMITS.gamePerDay : 50;
  if (today >= cap) return { granted: false, limit: true };
  try {
    const pack = await prisma.stickerPack.create({ data: { userId, source, sourceRef }, select: { id: true } });
    await prisma.notification
      .create({
        data: {
          userId,
          type: "SYSTEM_ALERT",
          subtype: "STICKER_PACK",
          title: "🎁 ¡Ganaste un sobre de figuritas!",
          message: `${reason ? reason + ". " : ""}Abrilo y pegá tus figuritas en el álbum.`,
          actionUrl: "/sobres",
        },
      })
      .catch(() => {});
    return { granted: true, packId: pack.id };
  } catch (e) {
    if (e?.code === "P2002") return { granted: false, already: true };
    throw e;
  }
}

function pickRarity(available) {
  const opts = RARITIES.filter((r) => available[r]?.length);
  const total = opts.reduce((s, r) => s + WEIGHTS[r], 0);
  let n = crypto.randomInt(0, total);
  for (const r of opts) {
    if (n < WEIGHTS[r]) return r;
    n -= WEIGHTS[r];
  }
  return opts[0];
}

/** Abre un sobre para un álbum aprobado. Devuelve las figuritas que salieron (con si eran nuevas). */
export async function openPack(userId, packId, albumId) {
  const album = await prisma.stickerAlbum.findFirst({
    where: { id: albumId, status: "APPROVED" },
    select: { id: true, title: true, stickers: { select: { id: true, number: true, title: true, imageUrl: true, thumbUrl: true, rarity: true } } },
  });
  if (!album || !album.stickers.length) return { error: "Ese álbum no está disponible" };

  // Reclamo atómico del sobre (si dos pedidos llegan juntos, se abre una sola vez)
  const claimed = await prisma.stickerPack.updateMany({
    where: { id: packId, userId, openedAt: null },
    data: { openedAt: new Date(), albumId },
  });
  if (!claimed.count) return { error: "Ese sobre ya se abrió" };

  const byRarity = {};
  for (const s of album.stickers) (byRarity[s.rarity] ||= []).push(s);
  const drawn = Array.from({ length: PACK_SIZE }, () => {
    const list = byRarity[pickRarity(byRarity)];
    return list[crypto.randomInt(0, list.length)];
  });

  const ids = album.stickers.map((s) => s.id);
  const before = await prisma.userSticker.findMany({ where: { userId, stickerId: { in: ids } }, select: { stickerId: true } });
  const had = new Set(before.map((b) => b.stickerId));

  await prisma.$transaction(
    drawn.map((s) =>
      prisma.userSticker.upsert({
        where: { userId_stickerId: { userId, stickerId: s.id } },
        create: { userId, stickerId: s.id, count: 1 },
        update: { count: { increment: 1 } },
      })
    )
  );
  await prisma.stickerPack.update({ where: { id: packId }, data: { result: drawn.map((s) => s.id) } });

  const seen = new Set();
  const result = drawn.map((s) => {
    const isNew = !had.has(s.id) && !seen.has(s.id);
    seen.add(s.id);
    return { ...s, isNew };
  });

  // ¿Completó el álbum con este sobre?
  const haveNow = new Set([...had, ...drawn.map((s) => s.id)]);
  const completed = had.size < ids.length && haveNow.size === ids.length;
  if (completed) {
    await prisma.notification
      .create({
        data: {
          userId,
          type: "SYSTEM_ALERT",
          subtype: "ALBUM_COMPLETE",
          title: "🏆 ¡Completaste el álbum!",
          message: `Llenaste "${album.title}". Ya tenés la insignia en tu perfil.`,
          actionUrl: `/albumes/${album.id}`,
        },
      })
      .catch(() => {});
  }
  const scratch = await maybeScratch(userId).catch(() => null);
  return { ok: true, album: { id: album.id, title: album.title }, stickers: result, completed, progress: { have: haveNow.size, total: ids.length }, scratch };
}

/** Progreso del usuario en varios álbumes: { [albumId]: { have, total } } */
export async function progressFor(userId, albumIds) {
  if (!albumIds.length) return {};
  const totals = await prisma.sticker.groupBy({ by: ["albumId"], where: { albumId: { in: albumIds } }, _count: { _all: true } });
  const out = Object.fromEntries(totals.map((t) => [t.albumId, { have: 0, total: t._count._all }]));
  if (!userId) return out;
  const mine = await prisma.userSticker.findMany({
    where: { userId, sticker: { albumId: { in: albumIds } } },
    select: { sticker: { select: { albumId: true } } },
  });
  for (const m of mine) if (out[m.sticker.albumId]) out[m.sticker.albumId].have++;
  return out;
}

const okUrl = (u) => {
  try {
    const x = new URL(String(u || ""));
    return x.protocol === "https:" && (/\.public\.blob\.vercel-storage\.com$/.test(x.hostname) || x.hostname === "www.riftea.com");
  } catch {
    return false;
  }
};

/** Valida lo que manda el artista al crear un álbum. */
export function cleanAlbumInput(body) {
  const title = String(body?.title || "").trim().slice(0, 60);
  const description = String(body?.description || "").trim().slice(0, 600) || null;
  const coverUrl = body?.coverUrl && okUrl(body.coverUrl) ? String(body.coverUrl) : null;
  const raw = Array.isArray(body?.stickers) ? body.stickers : [];
  if (title.length < 3) return { error: "Poné un nombre para el álbum (mínimo 3 letras)." };
  if (raw.length < ALBUM_MIN || raw.length > ALBUM_MAX) return { error: `El álbum tiene que tener entre ${ALBUM_MIN} y ${ALBUM_MAX} figuritas.` };
  const stickers = raw.map((s, i) => ({
    number: i + 1,
    title: String(s?.title || "").trim().slice(0, 40) || null,
    imageUrl: String(s?.imageUrl || ""),
    thumbUrl: s?.thumbUrl && okUrl(s.thumbUrl) ? String(s.thumbUrl) : null,
    rarity: RARITIES.includes(s?.rarity) ? s.rarity : "COMMON",
  }));
  if (stickers.some((s) => !okUrl(s.imageUrl))) return { error: "Hay figuritas sin imagen. Subilas de nuevo." };
  if (!stickers.some((s) => s.rarity === "COMMON")) return { error: "Tiene que haber al menos una figurita común." };
  return { title, description, coverUrl: coverUrl || stickers[0].imageUrl, stickers };
}

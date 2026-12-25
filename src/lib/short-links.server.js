import "server-only";
// Links cortos para compartir. Sin tabla nueva, en settings:
//   short:<nombre>   → ruta  (con nombre, lo elige el superadmin: riftea.com/ludo)
//   shortc:<código>  → ruta  (automático: riftea.com/s/k7p2)
//   short_rev:<ruta> → { slug, code }  (para saber el corto de una página)
import crypto from "crypto";
import fs from "fs";
import path from "path";
import prisma from "@/lib/prisma";

const ALLOWED = /^\/(marketplace|sorteo|tienda|albumes)\/[A-Za-z0-9_-]{5,40}$/;
export const isShareablePath = (p) => ALLOWED.test(String(p || ""));

// Nombres que ya son páginas de Riftea (o archivos) y no pueden usarse como atajo
let reservedCache = null;
function reserved() {
  if (reservedCache) return reservedCache;
  const set = new Set(
    "s api _next static login logout robots sitemap favicon admin albumes auth ayuda billetera estadisticas guias jugar leer manifest marketplace mis-compras mis-sorteos mis-tickets notificaciones pagar perfil premios referidos sobres soporte sorteo sorteos terminos tienda ventas capturas figuritas fonts brand uploads vendor sw llms logo icon apple-icon sin-conexion".split(" ")
  );
  try {
    for (const d of fs.readdirSync(path.join(process.cwd(), "src", "app"))) set.add(d.replace(/\.[a-z]+$/, "").toLowerCase());
  } catch {}
  try {
    for (const d of fs.readdirSync(path.join(process.cwd(), "public"))) set.add(d.replace(/\.[a-z0-9]+$/i, "").toLowerCase());
  } catch {}
  reservedCache = set;
  return set;
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;
export function cleanSlug(v) {
  return String(v || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

async function getVal(key) {
  const r = await prisma.setting.findUnique({ where: { key }, select: { value: true } }).catch(() => null);
  return r?.value ?? null;
}
async function getRev(p) {
  try {
    return JSON.parse((await getVal(`short_rev:${p}`)) || "{}");
  } catch {
    return {};
  }
}
async function putRev(p, rev) {
  const key = `short_rev:${p}`;
  const value = JSON.stringify(rev);
  await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

export async function resolveNamed(slug) {
  return getVal(`short:${String(slug || "").toLowerCase()}`);
}
export async function resolveCode(code) {
  return getVal(`shortc:${String(code || "").toLowerCase()}`);
}

// ¿Existe la página? (para no crear códigos de cualquier cosa)
async function pageExists(p) {
  const [, kind, id] = p.split("/");
  const q = { where: { id }, select: { id: true } };
  if (kind === "marketplace") return !!(await prisma.product.findUnique(q).catch(() => null));
  if (kind === "sorteo") return !!(await prisma.raffle.findUnique(q).catch(() => null));
  if (kind === "tienda") return !!(await prisma.user.findUnique(q).catch(() => null));
  if (kind === "albumes") return !!(await prisma.stickerAlbum.findUnique(q).catch(() => null));
  return false;
}

/** Corto de una página: el que tiene nombre o, si no, uno automático (lo crea la primera vez). */
export async function shortFor(p) {
  if (!isShareablePath(p)) return null;
  const rev = await getRev(p);
  if (rev.slug) return `/${rev.slug}`;
  if (rev.code) return `/s/${rev.code}`;
  if (!(await pageExists(p))) return null;
  const ABC = "abcdefghjkmnpqrstuvwxyz23456789";
  for (let len = 4; len <= 7; len++) {
    const code = Array.from({ length: len }, () => ABC[crypto.randomInt(0, ABC.length)]).join("");
    try {
      await prisma.setting.create({ data: { key: `shortc:${code}`, value: p } });
      await putRev(p, { ...rev, code });
      return `/s/${code}`;
    } catch {
      // ese código ya existe: probamos otro un poco más largo
    }
  }
  return null;
}

export async function getNamed(p) {
  return (await getRev(p)).slug || "";
}

/** Pone (o saca, con slug vacío) el nombre corto de una página. */
export async function setNamed(p, rawSlug) {
  if (!isShareablePath(p)) return { ok: false, error: "Esa página no se puede acortar" };
  const rev = await getRev(p);
  const slug = cleanSlug(rawSlug);
  if (!slug) {
    if (rev.slug) await prisma.setting.delete({ where: { key: `short:${rev.slug}` } }).catch(() => {});
    await putRev(p, { ...rev, slug: undefined });
    return { ok: true, slug: "" };
  }
  if (!SLUG.test(slug)) return { ok: false, error: "Usá letras, números y guiones (2 a 30)" };
  if (slug.length < 2) return { ok: false, error: "Muy corto" };
  if (reserved().has(slug)) return { ok: false, error: `"${slug}" ya es una página de Riftea, elegí otro` };
  const taken = await resolveNamed(slug);
  if (taken && taken !== p) return { ok: false, error: `riftea.com/${slug} ya lo usa otra página` };
  if (rev.slug && rev.slug !== slug) await prisma.setting.delete({ where: { key: `short:${rev.slug}` } }).catch(() => {});
  await prisma.setting.upsert({ where: { key: `short:${slug}` }, update: { value: p }, create: { key: `short:${slug}`, value: p } });
  await putRev(p, { ...rev, slug });
  return { ok: true, slug };
}

// Tarjeta propia para compartir un atajo con nombre (ej. el flyer de Navidad): imagen, título y texto.
// Si tiene, riftea.com/<nombre> muestra esa tarjeta en WhatsApp en vez de la de la página.
export async function getMeta(slug) {
  try {
    const v = JSON.parse((await getVal(`short_meta:${String(slug || "").toLowerCase()}`)) || "null");
    return v && v.image ? v : null;
  } catch {
    return null;
  }
}
export async function setMeta(slug, meta) {
  const key = `short_meta:${slug}`;
  const image = String(meta?.image || "").trim();
  if (!image) {
    await prisma.setting.delete({ where: { key } }).catch(() => {});
    return null;
  }
  if (!/^https:\/\//.test(image) && !image.startsWith("/")) throw new Error("Imagen inválida");
  const value = JSON.stringify({
    image,
    title: String(meta?.title || "").slice(0, 90),
    description: String(meta?.description || "").slice(0, 200),
    v: Date.now().toString(36),
  });
  await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  return JSON.parse(value);
}

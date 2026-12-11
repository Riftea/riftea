// src/lib/private-storage.js
// Archivos privados de los productos (lo que recibe el comprador).
// - Producción: Supabase Storage (bucket privado) con URLs firmadas.
// - Local sin Supabase: carpeta .private-storage/ (fuera de public/ y de git)
//   y descarga por /api/files/private con un link firmado que vence.
import crypto from "crypto";
import path from "path";
import { mkdir, writeFile, readFile, stat } from "fs/promises";

const BUCKET = process.env.SUPABASE_BUCKET || "private-products";
export const DISK_ROOT = path.join(process.cwd(), ".private-storage");

function isLocalHost(u) {
  try {
    const h = new URL(u).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
  } catch {
    return true; // sin URL válida → disco
  }
}

/** "disk" en desarrollo con Supabase local (o sin Supabase); "supabase" en el resto. */
export function storageMode() {
  const forced = String(process.env.PRIVATE_STORAGE || "").toLowerCase();
  if (forced === "supabase" || forced === "disk") return forced;
  if (process.env.VERCEL) return "supabase";
  return isLocalHost(process.env.SUPABASE_URL) ? "disk" : "supabase";
}

async function supabase() {
  const { supabaseAdmin } = await import("@/lib/supabaseServer");
  return supabaseAdmin;
}

/** Ruta relativa segura (sin "..", sin barras al inicio). */
export function safeRelPath(p) {
  const norm = path.posix.normalize(String(p || "")).replace(/^\/+/, "");
  if (!norm || norm.startsWith("..") || norm.includes("/../") || norm.includes("\\")) return null;
  return norm;
}

export async function uploadPrivate(relPath, buffer, contentType) {
  const rel = safeRelPath(relPath);
  if (!rel) throw new Error("Ruta inválida");
  if (storageMode() === "disk") {
    const full = path.join(DISK_ROOT, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, buffer, { flag: "wx" });
    return rel;
  }
  const sb = await supabase();
  const { error } = await sb.storage.from(BUCKET).upload(rel, buffer, { contentType, upsert: false });
  if (error) throw new Error(error.message || "upload error");
  return rel;
}

function secret() {
  return process.env.NEXTAUTH_SECRET || process.env.CRON_SECRET || "dev-only-secret";
}

export function signDisk(rel, exp, name = "") {
  return crypto.createHmac("sha256", secret()).update(`${rel}|${exp}|${name}`).digest("hex");
}

/** Nombre de descarga legible a partir del título: "Mis primeras palabras - Animales.pdf" */
export function downloadName(title, storedPath) {
  const ext = path.posix.extname(String(storedPath || "")).toLowerCase().slice(0, 8);
  const base = String(title || "descarga")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "descarga";
  return `${base}${ext}`;
}

/** URL de descarga que vence en `expiresIn` segundos. */
export async function signedUrl(relPath, expiresIn = 3600, { name = "" } = {}) {
  const rel = safeRelPath(relPath);
  if (!rel) return null;
  if (storageMode() === "disk") {
    const exp = Math.floor(Date.now() / 1000) + expiresIn;
    const qs = new URLSearchParams({ p: rel, e: String(exp), n: name, s: signDisk(rel, exp, name) });
    return `/api/files/private?${qs.toString()}`;
  }
  const sb = await supabase();
  const { data, error } = await sb.storage
    .from(BUCKET)
    .createSignedUrl(rel, expiresIn, name ? { download: name } : undefined);
  if (error) throw new Error("No se pudo firmar la URL");
  return data?.signedUrl || null;
}

/** Solo modo disco: valida firma y devuelve { buffer, size } o null. */
export async function readDiskSigned({ p, e, s, n = "" }) {
  const rel = safeRelPath(p);
  const exp = parseInt(e || "0", 10);
  if (!rel || !exp || exp < Math.floor(Date.now() / 1000)) return null;
  const expected = signDisk(rel, exp, n || "");
  const given = String(s || "");
  if (given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
  const full = path.join(DISK_ROOT, rel);
  if (!full.startsWith(DISK_ROOT + path.sep)) return null;
  try {
    const st = await stat(full);
    return { buffer: await readFile(full), size: st.size };
  } catch {
    return null;
  }
}

/** true si la ruta privada pertenece a ese usuario (subida por él). */
export function isOwnPrivatePath(relPath, userId) {
  const rel = safeRelPath(relPath);
  if (!rel || !userId) return false;
  return ["products", "bonus", "uploads"].some((p) => rel.startsWith(`${p}/${userId}/`));
}

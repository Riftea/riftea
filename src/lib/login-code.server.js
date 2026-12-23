// Ingreso con código por mail: se manda un código de 6 números que vence a los 10 minutos.
// Se guarda solo el hash del código (en settings, key "login_code:<hash del mail>"), sin tabla nueva.
// Límites: 1 código por minuto y 5 por hora por mail, 15 por hora por IP; 5 intentos por código.
import crypto from "node:crypto";
import prisma from "@/lib/prisma";

const TTL_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;
const SECRET = () => process.env.NEXTAUTH_SECRET || "riftea-dev";

export const normEmail = (e) => String(e || "").trim().toLowerCase().slice(0, 200);
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const h = (s) => crypto.createHmac("sha256", SECRET()).update(s).digest("hex");
const keyOf = (email) => `login_code:${h("k:" + email).slice(0, 40)}`;

async function readRow(email) {
  const row = await prisma.setting.findUnique({ where: { key: keyOf(email) } });
  try {
    return row ? JSON.parse(row.value) : null;
  } catch {
    return null;
  }
}
const writeRow = (email, v) =>
  prisma.setting.upsert({ where: { key: keyOf(email) }, update: { value: JSON.stringify(v) }, create: { key: keyOf(email), value: JSON.stringify(v) } });

/** Crea un código nuevo. Devuelve { code } o { error, wait } si hay que esperar. */
export async function issueCode(email, ip) {
  const now = Date.now();
  const prev = (await readRow(email)) || {};
  const sends = (prev.sends || []).filter((t) => now - t < 3600 * 1000);
  if (sends.length && now - sends[sends.length - 1] < 60 * 1000) {
    return { error: "Esperá un minuto antes de pedir otro código.", wait: 60 };
  }
  if (sends.length >= 5) return { error: "Pediste muchos códigos. Probá en una hora o entrá con Google." };

  const ipKey = `login_ip:${h("ip:" + (ip || "?")).slice(0, 40)}`;
  const ipRow = await prisma.setting.findUnique({ where: { key: ipKey } });
  let ipSends = [];
  try {
    ipSends = (ipRow ? JSON.parse(ipRow.value) : []).filter((t) => now - t < 3600 * 1000);
  } catch {}
  if (ipSends.length >= 15) return { error: "Demasiados intentos desde esta conexión. Probá más tarde." };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  await writeRow(email, { h: h(`${email}:${code}`), exp: now + TTL_MS, tries: 0, sends: [...sends, now] });
  const ipVal = JSON.stringify([...ipSends, now]);
  await prisma.setting.upsert({ where: { key: ipKey }, update: { value: ipVal }, create: { key: ipKey, value: ipVal } });
  return { code };
}

/** true si el código es correcto (y lo consume). */
export async function checkCode(email, code) {
  const c = String(code || "").replace(/\D/g, "");
  if (c.length !== 6) return false;
  const row = await readRow(email);
  if (!row?.h || Date.now() > row.exp || row.tries >= MAX_TRIES) return false;
  const ok = crypto.timingSafeEqual(Buffer.from(row.h), Buffer.from(h(`${email}:${c}`)));
  if (!ok) {
    await writeRow(email, { ...row, tries: (row.tries || 0) + 1 });
    return false;
  }
  await writeRow(email, { sends: row.sends || [] }); // usado: ya no sirve
  return true;
}

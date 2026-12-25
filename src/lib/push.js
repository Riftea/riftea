// Notificaciones push al celu/navegador (Web Push con claves VAPID).
// Si faltan las claves en el entorno, no hace nada: la página funciona igual, sin avisos al celu.
//   NEXT_PUBLIC_VAPID_PUBLIC_KEY  (pública: la usa el navegador para suscribirse)
//   VAPID_PRIVATE_KEY             (secreta: solo el servidor)
//   VAPID_SUBJECT                 (contacto, ej. mailto:ayuda@riftea.com)
import webpush from "web-push";
import { routeForNotification } from "@/lib/notify-ui";

// Al tocar el aviso: el mismo destino que al tocarla en la campanita
function pushUrl(it) {
  let u = "/";
  try {
    u = routeForNotification(it.data || {}, { isAdmin: false, isSuper: false }) || "/";
  } catch {}
  return typeof u === "string" && u.startsWith("/") && !u.startsWith("//") ? u : "/";
}

// Solo servicios de push conocidos (Google, Mozilla, Apple, Microsoft)
export function isKnownPushEndpoint(raw) {
  try {
    const u = new URL(String(raw || ""));
    if (u.protocol !== "https:" || u.username || u.password) return false;
    return /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

let ready = null;
export function pushConfigured() {
  if (ready !== null) return ready;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (ready = false);
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:ayuda@riftea.com", pub, priv);
    ready = true;
  } catch (e) {
    console.error("[push] claves VAPID inválidas", e?.message);
    ready = false;
  }
  return ready;
}

/**
 * Manda un aviso a todos los dispositivos de cada usuario.
 * items: [{ userId, title, body, url, tag?, ttl? }] · Devuelve a cuántos dispositivos salió.
 * Con tag, el aviso nuevo reemplaza al anterior y vuelve a sonar.
 * Usa su propio cliente de base (`db`) para no depender de una transacción abierta.
 */
export async function sendPush(db, items) {
  if (!pushConfigured() || !items?.length) return;
  const userIds = [...new Set(items.map((i) => i.userId).filter(Boolean))];
  if (!userIds.length) return;
  const subs = await db.pushSubscription.findMany({ where: { userId: { in: userIds } } });
  if (!subs.length) return;

  const byUser = new Map();
  for (const s of subs) byUser.set(s.userId, [...(byUser.get(s.userId) || []), s]);

  const dead = [];
  const used = [];
  await Promise.all(
    items.flatMap((it) =>
      (byUser.get(it.userId) || []).map(async (s) => {
        const payload = JSON.stringify({
          title: String(it.title || "Riftea").slice(0, 120),
          body: String(it.body || "").slice(0, 240),
          url: pushUrl(it),
          ...(it.tag ? { tag: it.tag } : {}),
        });
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
            TTL: it.ttl || 60 * 60 * 24,
            ...(it.tag ? { urgency: "high" } : {}),
            timeout: 5000,
          });
          used.push(s.id);
        } catch (e) {
          // 404/410: el navegador dio de baja la suscripción → se borra
          if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(s.id);
          else console.warn("[push] no se pudo enviar", e?.statusCode || e?.message);
        }
      })
    )
  );
  if (dead.length) await db.pushSubscription.deleteMany({ where: { id: { in: dead } } }).catch(() => {});
  if (used.length) await db.pushSubscription.updateMany({ where: { id: { in: used } }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return used.length;
}

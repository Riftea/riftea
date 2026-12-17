// Chances: cada ticket comprado (cada $10.000) son 5 chances.
// En la base, cada fila de "tickets" es UNA chance; las 5 de un mismo ticket
// comparten bundleCode (el código visible del ticket) y tienen chanceIndex 1..5.
// Los sorteos cuentan chances: cada chance es un número en la bolsa del sorteo.
// Archivo sin dependencias de servidor: se usa también en el navegador.

export const CHANCES_PER_TICKET = 5;

export const pluralChances = (n) => `${n} ${n === 1 ? "chance" : "chances"}`;

/** Código del ticket al que pertenece una chance (las viejas sin grupo usan su propio código). */
export const bundleOf = (t) => t?.bundleCode || t?.code || t?.id;

const isFree = (t) => t && t.status === "AVAILABLE" && !t.isUsed && !t.raffleId;

/**
 * Ordena las chances libres para usarlas en este orden:
 * 1) las de tickets ya empezados (así no quedan muchos tickets con 1 chance suelta),
 * 2) las de los tickets más viejos,
 * 3) dentro del ticket, por número de chance.
 * `all` es la lista completa del usuario (libres y usadas) para saber qué tickets están empezados.
 */
export function orderFreeChances(all) {
  const list = Array.isArray(all) ? all : [];
  const started = new Set(list.filter((t) => !isFree(t)).map(bundleOf));
  const firstSeen = new Map();
  for (const t of list) {
    const k = bundleOf(t);
    const at = new Date(t.generatedAt || t.createdAt || 0).getTime();
    if (!firstSeen.has(k) || at < firstSeen.get(k)) firstSeen.set(k, at);
  }
  return list
    .filter(isFree)
    .sort((a, b) => {
      const ka = bundleOf(a);
      const kb = bundleOf(b);
      const sa = started.has(ka) ? 0 : 1;
      const sb = started.has(kb) ? 0 : 1;
      if (sa !== sb) return sa - sb;
      const fa = firstSeen.get(ka) ?? 0;
      const fb = firstSeen.get(kb) ?? 0;
      if (fa !== fb) return fa - fb;
      if (ka !== kb) return String(ka).localeCompare(String(kb));
      return (a.chanceIndex || 0) - (b.chanceIndex || 0);
    });
}

/**
 * Agrupa las chances del usuario por ticket, para "Mis tickets".
 * Devuelve [{ code, createdAt, chances: [...ordenadas], used, free }]
 */
export function groupByTicket(all) {
  const map = new Map();
  for (const t of Array.isArray(all) ? all : []) {
    const k = bundleOf(t);
    if (!map.has(k)) map.set(k, { code: k, createdAt: t.generatedAt || t.createdAt, chances: [] });
    const g = map.get(k);
    g.chances.push(t);
    const at = t.generatedAt || t.createdAt;
    if (at && (!g.createdAt || new Date(at) < new Date(g.createdAt))) g.createdAt = at;
  }
  return [...map.values()]
    .map((g) => {
      g.chances.sort((a, b) => (a.chanceIndex || 0) - (b.chanceIndex || 0));
      g.free = g.chances.filter(isFree).length;
      g.used = g.chances.length - g.free;
      return g;
    })
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

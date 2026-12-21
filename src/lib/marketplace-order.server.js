// Orden del marketplace que arma el superadmin. Se guarda en Setting (key "marketplace_order") como
// { pinned: [ids], order: [ids] }. Orden por defecto ("Destacados"):
//   1) los fijados, en su orden  2) lo nuevo que todavía no se ordenó (más nuevo primero)  3) el resto, en el orden guardado.
import prisma from "@/lib/prisma";

const KEY = "marketplace_order";
const MAX = 2000;
const cleanIds = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === "string" && x.length > 0 && x.length <= 64))].slice(0, MAX);

export async function getMarketplaceOrder() {
  try {
    const row = await prisma.setting.findUnique({ where: { key: KEY } });
    const v = row ? JSON.parse(row.value) : {};
    return { pinned: cleanIds(v.pinned), order: cleanIds(v.order) };
  } catch {
    return { pinned: [], order: [] };
  }
}

export async function saveMarketplaceOrder({ pinned, order }) {
  const value = JSON.stringify({ pinned: cleanIds(pinned), order: cleanIds(order) });
  await prisma.setting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

/** rows: [{ id, createdAt }] → ids en el orden destacado */
export function arrange(rows, { pinned, order }) {
  const pinPos = new Map(pinned.map((id, i) => [id, i]));
  const ordPos = new Map(order.map((id, i) => [id, i]));
  const rank = (r) => (pinPos.has(r.id) ? 0 : ordPos.has(r.id) ? 2 : 1);
  return [...rows]
    .sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 0) return pinPos.get(a.id) - pinPos.get(b.id);
      if (ra === 2) return ordPos.get(a.id) - ordPos.get(b.id);
      return new Date(b.createdAt) - new Date(a.createdAt);
    })
    .map((r) => r.id);
}

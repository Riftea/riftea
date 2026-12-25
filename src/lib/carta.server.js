// 🎅 Regalo de Papá Noel: un HTML que ve un solo usuario y, al abrirlo, plata en su billetera.
// Vive en Setting (sin migración). El nombre, el mail y el HTML NO van en el código: se cargan en /admin/carta.
//   carta:<userId> → { name, amountCents, file, openedAt, to, toAt, paidAt, createdAt }
// No es saldo de WalletMove a propósito: no se puede gastar en chances ni espera 15 días;
// se elige a quién mandarlo y la transferencia la hace el superadmin a mano.
import prisma from "@/lib/prisma";

const PRE = "carta:";
const keyOf = (userId) => `${PRE}${userId}`;
const nowIso = () => new Date().toISOString();

const parse = (row) => {
  try {
    return row ? JSON.parse(row.value) : null;
  } catch {
    return null;
  }
};

// El monto no se manda hasta que lo abre: es sorpresa
export const publicCarta = (c) =>
  c && { name: c.name, opened: !!c.openedAt, amountCents: c.openedAt ? c.amountCents : null, to: c.to, paid: !!c.paidAt };

export async function getCarta(userId) {
  return parse(await prisma.setting.findUnique({ where: { key: keyOf(userId) }, select: { value: true } }));
}

/** Cambia la carta solo si nadie la tocó en el medio (dos toques seguidos no la mandan dos veces). */
async function change(userId, fn) {
  const key = keyOf(userId);
  for (let i = 0; i < 4; i++) {
    const row = await prisma.setting.findUnique({ where: { key }, select: { value: true } });
    const cur = parse(row);
    if (!cur) return { carta: null, changed: false };
    const next = fn(cur);
    if (!next) return { carta: cur, changed: false };
    const r = await prisma.setting.updateMany({ where: { key, value: row.value }, data: { value: JSON.stringify(next) } });
    if (r.count === 1) return { carta: next, changed: true };
  }
  throw new Error("BUSY");
}

export const markOpened = (userId) => change(userId, (c) => (c.openedAt ? null : { ...c, openedAt: nowIso() }));
export const chooseTarget = (userId, to) => change(userId, (c) => (c.to || !c.openedAt ? null : { ...c, to, toAt: nowIso() }));
export const markPaid = (userId) => change(userId, (c) => (c.to && !c.paidAt ? { ...c, paidAt: nowIso() } : null));

export async function createCarta(userId, { name, amountCents, file }) {
  const key = keyOf(userId);
  const value = JSON.stringify({ name, amountCents, file, openedAt: null, to: null, toAt: null, paidAt: null, createdAt: nowIso() });
  await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

export const deleteCarta = (userId) => prisma.setting.deleteMany({ where: { key: { in: [keyOf(userId)] } } });

export async function listCartas() {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: PRE } } });
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.key.slice(PRE.length)) } }, select: { id: true, email: true } });
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: users.map((u) => u.id) } }, select: { userId: true } });
  const devices = (id) => subs.filter((s) => s.userId === id).length; // celus con avisos activados
  const mail = new Map(users.map((u) => [u.id, u.email]));
  return rows
    .map((r) => ({ userId: r.key.slice(PRE.length), email: mail.get(r.key.slice(PRE.length)) || "(usuario borrado)", devices: devices(r.key.slice(PRE.length)), ...parse(r) }))
    .filter((c) => c.createdAt)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

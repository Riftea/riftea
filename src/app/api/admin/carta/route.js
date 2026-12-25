// Regalos de Papá Noel (solo superadmin)
//   GET → lista · POST → mandar · PATCH {userId} → ya transferí · DELETE {userId} → borrar
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/authz";
import { isOwnPrivatePath, privateFileInfo } from "@/lib/private-storage";
import { createCarta, deleteCarta, getCarta, listCartas, markPaid } from "@/lib/carta.server";

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const superSession = async () => {
  const s = await getServerSession(authOptions);
  return s?.user?.id && isSuperAdmin(s) ? s : null;
};
const DENY = () => json({ error: "Solo el superadmin" }, 403);
const log = (s, action, targetId, newValues) =>
  prisma.auditLog.create({ data: { action, userId: s.user.id, targetType: "user", targetId, newValues } }).catch((e) => console.error("[carta] log:", e?.message));
const notify = (userId, title, message, actionUrl) =>
  prisma.notification.create({ data: { userId, type: "SYSTEM_ALERT", subtype: "CARTA_REGALO", title, message, actionUrl } }).catch((e) => console.error("[carta] aviso:", e?.message));

export async function GET() {
  if (!(await superSession())) return DENY();
  return json({ ok: true, items: await listCartas() });
}

export async function POST(req) {
  const s = await superSession();
  if (!s) return DENY();
  const b = await req.json().catch(() => ({}));
  const email = String(b.email || "").trim();
  const name = String(b.name || "").trim().slice(0, 30);
  const amount = Math.trunc(Number(b.amount));
  const file = String(b.file || "");
  if (!email.includes("@")) return json({ error: "Poné el mail con el que entra a Riftea" }, 400);
  if (!name) return json({ error: "Poné el nombre" }, 400);
  if (!(amount > 0 && amount <= 1_000_000)) return json({ error: "El monto va de $1 a $1.000.000" }, 400);
  if (!isOwnPrivatePath(file, s.user.id) || !/\.html?$/i.test(file)) return json({ error: "Subí un archivo .html" }, 400);
  const info = await privateFileInfo(file).catch(() => null);
  if (!info) return json({ error: "No se encontró el archivo subido" }, 400);
  if (info.size > 15_000_000) return json({ error: "El HTML pesa más de 15 MB" }, 413);

  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  if (!user) return json({ error: "No hay ningún usuario con ese mail" }, 404);
  const prev = await getCarta(user.id);
  if (prev?.to && !prev.paidAt) return json({ error: "Ya eligió a quién mandárselo: primero marcá esa transferencia como enviada" }, 409);

  await createCarta(user.id, { name, amountCents: amount * 100, file });
  await log(s, "carta_created", user.id, { amountCents: amount * 100 });
  await notify(user.id, `🎅 ¡${name}, Papá Noel te dejó algo!`, "Es solo para vos. ¡Tocá acá para descubrirlo!", "/carta");
  return json({ ok: true });
}

export async function PATCH(req) {
  const s = await superSession();
  if (!s) return DENY();
  const userId = String((await req.json().catch(() => ({}))).userId || "");
  const { carta, changed } = await markPaid(userId);
  if (!carta) return json({ error: "No encontrada" }, 404);
  if (!changed) return json({ error: carta.paidAt ? "Ya estaba marcada" : "Todavía no eligió a quién mandárselo" }, 400);
  await log(s, "carta_paid", userId, { to: carta.to, amountCents: carta.amountCents });
  await notify(userId, "🎁 ¡Tu regalo ya llegó!", `Lo tiene ${carta.to === "mama" ? "mamá" : "papá"}. ¡A elegir!`, "/billetera");
  return json({ ok: true });
}

export async function DELETE(req) {
  const s = await superSession();
  if (!s) return DENY();
  const userId = String((await req.json().catch(() => ({}))).userId || "");
  const r = await deleteCarta(userId);
  if (r.count) await log(s, "carta_deleted", userId, {});
  return json({ ok: true });
}

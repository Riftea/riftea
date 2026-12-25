// POST { userId } → una notificación al celu de quien todavía no abrió su regalo (solo superadmin).
// La pantalla /admin/carta la llama cada 30 s durante un ratito y para sola cuando lo abre.
// No crea avisos en la campanita: solo suena el celu.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/authz";
import { getCarta } from "@/lib/carta.server";
import { sendPush } from "@/lib/push";

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req) {
  const s = await getServerSession(authOptions);
  if (!s?.user?.id || !isSuperAdmin(s)) return json({ error: "Solo el superadmin" }, 403);
  const userId = String((await req.json().catch(() => ({}))).userId || "");
  const c = await getCarta(userId);
  if (!c) return json({ error: "No encontrado" }, 404);
  if (c.openedAt) return json({ ok: true, opened: true, sent: 0 });
  const sent = await sendPush(prisma, [
    {
      userId,
      title: `🎅 ¡${c.name}, Papá Noel te dejó algo!`,
      body: "Es solo para vos. ¡Tocá acá para descubrirlo!",
      data: { actionUrl: "/carta" },
      tag: "papa-noel", // reemplaza al anterior en vez de juntar veinte
      ttl: 60, // si el celu está apagado, no le llegan todos juntos después
    },
  ]);
  return json({ ok: true, opened: false, sent: sent || 0 });
}

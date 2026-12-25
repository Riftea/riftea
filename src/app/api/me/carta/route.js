// GET → mi carta de Papá Noel (o null)
// POST { open: true }        → lo abrí (aparece la plata en la billetera)
// POST { to: "mama"|"papa" } → a quién se le manda el regalo (una sola vez)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { chooseTarget, getCarta, markOpened, publicCarta } from "@/lib/carta.server";
import { formatARS } from "@/lib/commerce";

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return json({ ok: false, error: "No autenticado" }, 401);
  return json({ ok: true, carta: publicCarta(await getCarta(session.user.id)) });
}

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return json({ ok: false, error: "No autenticado" }, 401);
  const body = await req.json().catch(() => ({}));
  try {
    if (body?.to !== undefined) {
      if (!["mama", "papa"].includes(body.to)) return json({ ok: false, error: "Elegí mamá o papá" }, 400);
      const { carta, changed } = await chooseTarget(userId, body.to);
      if (!carta) return json({ ok: false, error: "No hay carta" }, 404);
      if (!carta.to) return json({ ok: false, error: "Primero abrí el regalo" }, 400);
      if (changed) {
        const admins = await prisma.user.findMany({ where: { role: "SUPERADMIN" }, select: { id: true } });
        await prisma.notification
          .createMany({
            data: admins.map((a) => ({
              userId: a.id,
              type: "SYSTEM_ALERT",
              subtype: "CARTA_ELEGIDA",
              title: `🎅 ${carta.name} ya eligió`,
              message: `Transferí ${formatARS(carta.amountCents)} a su ${carta.to === "mama" ? "mamá" : "papá"} y después marcalo como enviado.`,
              actionUrl: "/admin/carta",
            })),
          })
          .catch((e) => console.error("[carta] aviso:", e?.message));
      }
      return json({ ok: true, carta: publicCarta(carta) });
    }
    if (body?.open !== true) return json({ ok: false, error: "Pedido inválido" }, 400);
    const { carta } = await markOpened(userId);
    if (!carta) return json({ ok: false, error: "No hay carta" }, 404);
    return json({ ok: true, carta: publicCarta(carta) });
  } catch (e) {
    console.error("[carta]", e?.message);
    return json({ ok: false, error: "Probá de nuevo" }, 500);
  }
}

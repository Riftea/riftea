// GET → el HTML de mi regalo (o un enlace firmado si pesa más de 4 MB, como los juegos). Solo lo ve su dueño.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { getCarta } from "@/lib/carta.server";
import { privateFileInfo, readPrivateFile, signedUrl } from "@/lib/private-storage";

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return json({ error: "No autenticado" }, 401);
  const c = await getCarta(session.user.id);
  if (!c?.file) return json({ error: "No hay regalo" }, 404);
  const info = await privateFileInfo(c.file).catch(() => null);
  if (info?.size > 4_000_000) {
    const url = await signedUrl(c.file, 300).catch(() => null);
    return url ? json({ url }) : json({ error: "No se pudo abrir" }, 502);
  }
  const buf = await readPrivateFile(c.file).catch(() => null);
  return buf ? json({ html: buf.toString("utf8") }) : json({ error: "No se pudo abrir" }, 502);
}

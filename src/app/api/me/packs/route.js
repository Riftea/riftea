export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET → mis sobres sin abrir
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: true, items: [] });
  const items = await prisma.stickerPack.findMany({
    where: { userId: session.user.id, openedAt: null },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: { id: true, source: true, createdAt: true },
  });
  return Response.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
}

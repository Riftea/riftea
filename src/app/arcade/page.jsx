import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { game } from "./game";
import Player from "./Player";

export const dynamic = "force-dynamic";

export default async function Arcade() {
  const id = process.env.RIFTEA_PIOPOP_PRODUCT_ID?.trim();
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const owned = Boolean(id && userId && await prisma.purchase.findFirst({
    where: { userId, status: { in: ACCESS_STATUSES }, items: { some: { productId: id } } },
    select: { id: true },
  }));
  const html = game(owned);
  return <Player html={html} owned={owned} product={id || ""} />;
}

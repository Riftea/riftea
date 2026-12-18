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
  const html = owned ? game.replace("LIMIT", "8") : game
    .replace("LIMIT", "1")
    .replace("seed=level*713", "seed=713")
    .replace("total=2+Math.floor(level/3)", "total=2")
    .replace("30+total-level+(level===3?6:0)", "31")
    .replaceAll("level<3?3:level<7?4:5", "3")
    .replace("if(level>1)for(let i=37;i<42;i++)a[i]=rand(level<3?3:4)", "");
  return <Player html={html} owned={owned} product={id || ""} />;
}

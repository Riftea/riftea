// GET /api/raffles/featured → sorteo para el inicio:
// el que eligió el superadmin, o si no, el más cerca de sortearse (mayor % del cupo).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import prisma from "@/lib/prisma";

const LIVE = { status: { in: ["ACTIVE", "PUBLISHED", "READY_TO_DRAW"] }, listingStatus: "APPROVED", isPrivate: false, owner: { storePrivate: false } };
const SELECT = {
  id: true,
  title: true,
  imageUrl: true,
  prizeValue: true,
  maxParticipants: true,
  status: true,
  drawAt: true,
  endsAt: true,
  featured: true,
  _count: { select: { participations: true } },
};

export async function GET() {
  try {
    let raffle = await prisma.raffle.findFirst({ where: { ...LIVE, featured: true }, select: SELECT });
    let reason = "featured";
    if (!raffle) {
      const candidates = await prisma.raffle.findMany({ where: { ...LIVE, maxParticipants: { gt: 0 } }, select: SELECT, take: 50 });
      candidates.sort(
        (a, b) => b._count.participations / b.maxParticipants - a._count.participations / a.maxParticipants
      );
      raffle = candidates[0] || null;
      reason = "closest";
    }

    let participants = 0;
    if (raffle) {
      const rows = await prisma.participation.findMany({
        where: { raffleId: raffle.id, isActive: true },
        select: { ticket: { select: { userId: true } } },
      });
      participants = new Set(rows.map((r) => r.ticket?.userId).filter(Boolean)).size;
    }

    const [activeRaffles, activePlayers] = await Promise.all([
      prisma.raffle.count({ where: LIVE }),
      prisma.ticket
        .findMany({ where: { status: "IN_RAFFLE" }, select: { userId: true }, distinct: ["userId"] })
        .then((r) => r.length)
        .catch(() => 0),
    ]);

    return Response.json({
      ok: true,
      reason,
      raffle: raffle
        ? {
            id: raffle.id,
            title: raffle.title,
            imageUrl: raffle.imageUrl,
            prizeValue: raffle.prizeValue,
            maxParticipants: raffle.maxParticipants,
            tickets: raffle._count.participations,
            participants,
            status: raffle.status,
            drawAt: raffle.drawAt,
          }
        : null,
      stats: { activeRaffles, activePlayers },
    });
  } catch (e) {
    console.error("GET /api/raffles/featured error:", e);
    return Response.json({ ok: false, raffle: null, stats: { activeRaffles: 0, activePlayers: 0 } }, { status: 500 });
  }
}

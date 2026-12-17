// Seguidores de organizadores: avisar cuando publican un sorteo nuevo.
import prisma from "@/lib/prisma";
import { publicName } from "@/lib/public-user";

const SUBTYPE = "FOLLOWED_NEW_RAFFLE";

/**
 * Avisa a los seguidores del organizador que hay un sorteo nuevo.
 * Solo una vez por sorteo (si se vuelve a aprobar o a listar, no repite).
 * No falla nunca: es un extra.
 */
export async function notifyFollowersNewRaffle(raffleId) {
  try {
    const raffle = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, title: true, ownerId: true, isPrivate: true, listingStatus: true, owner: { select: { id: true, name: true, lastNameChange: true, storePrivate: true } } },
    });
    if (!raffle || raffle.isPrivate || raffle.listingStatus !== "APPROVED" || raffle.owner?.storePrivate) return 0;

    const already = await prisma.notification.findFirst({
      where: { subtype: SUBTYPE, raffleId: raffle.id },
      select: { id: true },
    });
    if (already) return 0;

    const followers = await prisma.follow.findMany({
      where: { organizerId: raffle.ownerId, followerId: { not: raffle.ownerId } },
      select: { followerId: true },
      take: 5000,
    });
    if (!followers.length) return 0;

    // Nombre público (el mismo del perfil), nunca el nombre real de Google
    const who = publicName(raffle.owner) || "Un organizador que seguís";
    await prisma.notification.createMany({
      data: followers.map((f) => ({
        userId: f.followerId,
        type: "RAFFLE_CREATED",
        subtype: SUBTYPE,
        title: `🎁 ${who} publicó un sorteo`,
        message: `"${raffle.title}" ya está abierto. ¡Entrá antes de que se complete!`,
        actionUrl: `/sorteo/${raffle.id}`,
        raffleId: raffle.id,
        targets: { raffleId: raffle.id, organizerId: raffle.ownerId },
      })),
    });
    return followers.length;
  } catch (e) {
    console.warn("[follow] no se pudo avisar a los seguidores:", e?.message || e);
    return 0;
  }
}

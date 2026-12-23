// src/services/prize.service.js
// Entrega del premio con palabra clave.
//
// 1. Al sortear, el 1° del ranking recibe la oferta (OFFERED) con N días para reclamar.
// 2. Si toca "Reclamar" a tiempo → CLAIMED y recibe una palabra clave (solo él la ve).
// 3. Al recibir el premio, se la dice al organizador. El organizador la carga →
//    DELIVERED y se libera lo recaudado al organizador (payoutStatus = RELEASED).
// 4. Si no reclama a tiempo → EXPIRED y pasa al siguiente del ranking (suplente),
//    salteando a quien ya haya perdido su turno.

import { publicName } from "@/lib/public-user";
import { credit } from "@/services/wallet.service";
import { POT_CONTRIBUTION_PER_TICKET } from "@/lib/ticket.server";
import crypto from "node:crypto";
import prisma from "@/lib/prisma";

export const MAX_KEYWORD_ATTEMPTS = 5;

export function claimDays() {
  const n = Number(process.env.PRIZE_CLAIM_DAYS);
  return Number.isFinite(n) && n > 0 ? n : 20;
}

const WORDS = [
  "tigre", "luna", "rio", "sol", "mate", "pampa", "cielo", "nube", "faro", "puma",
  "lago", "monte", "selva", "playa", "trueno", "brisa", "roble", "ceibo", "condor", "yacare",
  "tango", "bombo", "copa", "estrella", "cometa", "volcan", "glaciar", "duna", "oasis", "isla",
  "puerto", "barco", "ancla", "farol", "reloj", "llave", "brujula", "mapa", "tesoro", "corona",
  "dragon", "halcon", "lobo", "zorro", "carpincho", "ñandu", "tero", "hornero", "colibri", "delfin",
  "naranja", "limon", "durazno", "frutilla", "sandia", "mango", "coco", "pera", "uva", "kiwi",
  "rayo", "fuego", "hielo", "viento",
];

/** Palabra fácil de decir en voz alta: dos palabras y dos números (ej. "faro-mate-47"). */
export function generateKeyword() {
  const a = WORDS[crypto.randomInt(WORDS.length)];
  let b = WORDS[crypto.randomInt(WORDS.length)];
  while (b === a) b = WORDS[crypto.randomInt(WORDS.length)];
  return `${a}-${b}-${String(crypto.randomInt(100)).padStart(2, "0")}`;
}

/** Normaliza para comparar: sin mayúsculas, acentos ni separadores. */
export function normalizeKeyword(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function keywordsMatch(input, stored) {
  const a = Buffer.from(normalizeKeyword(input));
  const b = Buffer.from(normalizeKeyword(stored));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

async function notify(tx, data) {
  try {
    await tx.notification.create({ data: { isActionable: true, actionUrl: "/premios", ...data } });
  } catch (e) {
    console.warn("[prize] notificación no enviada:", e?.message || e);
  }
}

/**
 * Ofrece el premio al siguiente del ranking a partir de `fromRank`,
 * salteando usuarios que ya tuvieron (y perdieron) su turno.
 * Debe llamarse dentro de una transacción. Devuelve el reclamo creado o null.
 */
export async function offerNext(tx, raffleId, fromRank, { now = new Date() } = {}) {
  const raffle = await tx.raffle.findUnique({
    where: { id: raffleId },
    select: { id: true, title: true, ownerId: true, winnerParticipationId: true },
  });
  if (!raffle) throw new Error("RAFFLE_NOT_FOUND");

  const previous = await tx.prizeClaim.findMany({
    where: { raffleId },
    select: { userId: true, participationId: true },
  });
  const excludedUsers = new Set(previous.map((c) => c.userId));

  const candidates = await tx.participation.findMany({
    where: { raffleId, drawOrder: { gte: fromRank } },
    orderBy: { drawOrder: "asc" },
    select: { id: true, drawOrder: true, ticketId: true, ticket: { select: { userId: true, code: true } } },
  });
  const next = candidates.find((p) => p.ticket?.userId && !excludedUsers.has(p.ticket.userId));

  // El ganador vigente deja de serlo (si había uno anterior)
  if (raffle.winnerParticipationId) {
    const prev = await tx.participation.findUnique({
      where: { id: raffle.winnerParticipationId },
      select: { id: true, ticketId: true },
    });
    if (prev && prev.id !== next?.id) {
      await tx.participation.update({ where: { id: prev.id }, data: { isWinner: false } });
      await tx.ticket.update({ where: { id: prev.ticketId }, data: { status: "LOST", isWinner: false } });
    }
  }

  if (!next) {
    await tx.raffle.update({
      where: { id: raffleId },
      data: { payoutStatus: "NO_WINNER", winnerParticipationId: null, winnerId: null, winningTicket: null },
    });
    await notify(tx, {
      userId: raffle.ownerId,
      type: "SYSTEM_ALERT",
      subtype: "PRIZE_NO_CLAIMANT",
      title: "Nadie reclamó el premio",
      message: `Ningún participante de "${raffle.title}" reclamó el premio a tiempo. Escribinos desde Ayuda.`,
      raffleId,
    });
    return null;
  }

  const claim = await tx.prizeClaim.create({
    data: {
      raffleId,
      participationId: next.id,
      userId: next.ticket.userId,
      rank: next.drawOrder,
      status: "OFFERED",
      offeredAt: now,
      claimDeadline: new Date(now.getTime() + claimDays() * 24 * 60 * 60 * 1000),
    },
  });

  await tx.participation.update({ where: { id: next.id }, data: { isWinner: true } });
  await tx.ticket.update({ where: { id: next.ticketId }, data: { status: "WINNER", isWinner: true } });
  await tx.raffle.update({
    where: { id: raffleId },
    data: {
      winnerParticipationId: next.id,
      winnerId: next.ticket.userId,
      winningTicket: next.ticket.code,
      payoutStatus: "HELD",
    },
  });

  const suplente = next.drawOrder > 1;
  await notify(tx, {
    userId: next.ticket.userId,
    type: "RAFFLE_WINNER",
    subtype: suplente ? "PRIZE_OFFERED_ALTERNATE" : "PRIZE_OFFERED",
    title: suplente ? "🎉 ¡El premio pasó a vos!" : "🏆 ¡Ganaste!",
    message: `${suplente ? "Quedaste primero en la lista de suplentes de" : "Ganaste"} "${raffle.title}". Tenés ${claimDays()} días para tocar "Reclamar" en Mis premios.`,
    raffleId,
    ticketId: next.ticketId,
  });

  // Aviso al organizador: ya hay ganador (o pasó al suplente) y qué sigue
  if (raffle.ownerId && raffle.ownerId !== next.ticket.userId) {
    await notify(tx, {
      userId: raffle.ownerId,
      type: "SYSTEM_ALERT",
      subtype: suplente ? "PRIZE_TO_ALTERNATE" : "PRIZE_WINNER_DRAWN",
      title: suplente ? "🔁 El premio pasó al suplente" : "🏆 ¡Tu sorteo ya tiene ganador!",
      message: `${suplente ? "El ganador anterior no reclamó" : "Salió el ganador de"} "${raffle.title}" (ticket ${next.ticket.code}). Tiene ${claimDays()} días para reclamar el premio; cuando lo haga te avisamos para coordinar la entrega.`,
      raffleId,
    });
  }

  return claim;
}

/** El ganador reclama a tiempo: recibe la palabra clave. */
export async function claimPrize(claimId, userId, { now = new Date() } = {}) {
  await expireOverdueClaims({ claimId });
  const keyword = generateKeyword();

  return prisma.$transaction(async (tx) => {
    const res = await tx.prizeClaim.updateMany({
      where: { id: claimId, userId, status: "OFFERED", claimDeadline: { gt: now } },
      data: { status: "CLAIMED", claimedAt: now, keyword },
    });
    if (res.count !== 1) {
      const c = await tx.prizeClaim.findUnique({ where: { id: claimId }, select: { userId: true, status: true } });
      if (!c || c.userId !== userId) throw new Error("CLAIM_NOT_FOUND");
      if (c.status === "CLAIMED" || c.status === "DELIVERED") throw new Error("ALREADY_CLAIMED");
      throw new Error("CLAIM_EXPIRED");
    }
    const claim = await tx.prizeClaim.findUnique({
      where: { id: claimId },
      include: { raffle: { select: { id: true, title: true, ownerId: true } } },
    });
    await notify(tx, {
      userId: claim.raffle.ownerId,
      type: "SYSTEM_ALERT",
      subtype: "PRIZE_CLAIMED",
      title: "📦 El ganador reclamó el premio",
      message: `El ganador de "${claim.raffle.title}" reclamó el premio. Coordiná la entrega y pedile la palabra clave al entregarlo.`,
      raffleId: claim.raffle.id,
    });
    return { keyword, claim };
  });
}

/**
 * Lo que se libera al organizador. Normal: el valor del premio (el cupo lo cubre).
 * "Me arriesgo" (sorteado en la fecha límite): solo lo recaudado, sin pasar el valor del premio.
 */
export function collectedForPrizeCents(raffle) {
  const full = raffle.prizeValue * 100;
  if (!raffle.drawAtDeadline) return full;
  const perTicket = raffle.potContributionPerTicket ?? POT_CONTRIBUTION_PER_TICKET;
  const parts = raffle._count?.participations ?? 0;
  return Math.min(full, Math.round(parts * perTicket * 100));
}

/**
 * El organizador (o un admin) carga la palabra clave del ganador.
 * Si es correcta: DELIVERED y se libera lo recaudado.
 */
export async function deliverPrize(claimId, { actorId, isAdmin = false, keyword, now = new Date() }) {
  const claim = await prisma.prizeClaim.findUnique({
    where: { id: claimId },
    include: {
      raffle: {
        select: {
          id: true, title: true, ownerId: true, prizeValue: true, owner: { select: { role: true } },
          drawAtDeadline: true, potContributionPerTicket: true,
          _count: { select: { participations: { where: { isActive: true } } } },
        },
      },
    },
  });
  if (!claim) throw new Error("CLAIM_NOT_FOUND");
  if (claim.raffle.ownerId !== actorId && !isAdmin) throw new Error("NOT_ORGANIZER");
  if (claim.status === "DELIVERED") throw new Error("ALREADY_DELIVERED");
  if (claim.status !== "CLAIMED") throw new Error("NOT_CLAIMED_YET");

  // Reserva atómica de un intento: dos pedidos simultáneos no pueden pasar el límite.
  const reserved = await prisma.prizeClaim.updateMany({
    where: { id: claimId, status: "CLAIMED", keywordAttempts: { lt: MAX_KEYWORD_ATTEMPTS } },
    data: { keywordAttempts: { increment: 1 } },
  });
  if (reserved.count !== 1) throw new Error("TOO_MANY_ATTEMPTS");

  if (!keywordsMatch(keyword, claim.keyword)) {
    const updated = await prisma.prizeClaim.findUnique({
      where: { id: claimId },
      select: { keywordAttempts: true },
    });
    const left = Math.max(0, MAX_KEYWORD_ATTEMPTS - (updated?.keywordAttempts ?? MAX_KEYWORD_ATTEMPTS));
    const err = new Error(left > 0 ? "WRONG_KEYWORD" : "TOO_MANY_ATTEMPTS");
    err.attemptsLeft = left;
    throw err;
  }

  return prisma.$transaction(async (tx) => {
    const res = await tx.prizeClaim.updateMany({
      where: { id: claimId, status: "CLAIMED" },
      data: { status: "DELIVERED", deliveredAt: now },
    });
    if (res.count !== 1) throw new Error("ALREADY_DELIVERED");
    await tx.raffle.update({
      where: { id: claim.raffleId },
      data: { payoutStatus: "RELEASED", payoutReleasedAt: now },
    });
    // Lo recaudado para el premio pasa a la billetera del organizador (salvo sorteos de Riftea)
    if (String(claim.raffle.owner?.role || "").toUpperCase() !== "SUPERADMIN" && claim.raffle.prizeValue > 0) {
      await credit({
        db: tx,
        userId: claim.raffle.ownerId,
        kind: "PRIZE",
        amountCents: collectedForPrizeCents(claim.raffle),
        sourceId: claim.raffleId,
        note: `Premio entregado: ${claim.raffle.title}`,
        now,
      });
    }
    await notify(tx, {
      userId: claim.userId,
      type: "SYSTEM_ALERT",
      subtype: "PRIZE_DELIVERED",
      title: "✅ Entrega confirmada",
      message: `Se confirmó la entrega del premio de "${claim.raffle.title}". ¡Disfrutalo!`,
      raffleId: claim.raffleId,
    });
    await notify(tx, {
      userId: claim.raffle.ownerId,
      type: "SYSTEM_ALERT",
      subtype: "PAYOUT_RELEASED",
      title: "💰 Cobro liberado",
      message: `La palabra clave de "${claim.raffle.title}" es correcta. Lo recaudado quedó en tu billetera.`,
      raffleId: claim.raffleId,
    });
    return { delivered: true };
  });
}

/**
 * Solo admin: resetea los intentos de palabra clave de un premio bloqueado.
 * No toca el plazo ni el estado; el organizador vuelve a tener MAX_KEYWORD_ATTEMPTS intentos.
 */
export async function unlockKeywordAttempts(claimId, { now = new Date() } = {}) {
  const claim = await prisma.prizeClaim.findUnique({
    where: { id: claimId },
    include: { raffle: { select: { title: true, ownerId: true } } },
  });
  if (!claim) throw new Error("CLAIM_NOT_FOUND");
  if (claim.status !== "CLAIMED") throw new Error("NOT_CLAIMED_YET");
  if (claim.keywordAttempts < MAX_KEYWORD_ATTEMPTS) throw new Error("NOT_LOCKED");

  return prisma.$transaction(async (tx) => {
    await tx.prizeClaim.update({ where: { id: claimId }, data: { keywordAttempts: 0 } });
    await notify(tx, {
      userId: claim.raffle.ownerId,
      type: "SYSTEM_ALERT",
      subtype: "PRIZE_UNLOCKED",
      title: "🔓 Entrega desbloqueada",
      message: `Riftea desbloqueó la carga de la palabra clave de "${claim.raffle.title}". Pedísela de nuevo al ganador.`,
      raffleId: claim.raffleId,
    });
    return { unlocked: true, at: now };
  });
}

/** Solo admin: premios con la palabra clave bloqueada. */
export async function listLockedClaims() {
  const rows = await prisma.prizeClaim.findMany({
    where: { status: "CLAIMED", keywordAttempts: { gte: MAX_KEYWORD_ATTEMPTS } },
    include: { raffle: { select: { id: true, title: true, ownerId: true } } },
    orderBy: { claimedAt: "asc" },
  });
  return rows.map((c) => ({
    id: c.id,
    raffleId: c.raffle.id,
    raffleTitle: c.raffle.title,
    rank: c.rank,
    claimedAt: c.claimedAt,
    keywordAttempts: c.keywordAttempts,
  }));
}

/** Vence los reclamos fuera de plazo y pasa el premio al siguiente. */
export async function expireOverdueClaims({ claimId, raffleId, now = new Date() } = {}) {
  const overdue = await prisma.prizeClaim.findMany({
    where: {
      status: "OFFERED",
      claimDeadline: { lte: now },
      ...(claimId ? { id: claimId } : {}),
      ...(raffleId ? { raffleId } : {}),
    },
    select: { id: true, raffleId: true, rank: true },
    take: 50,
  });

  let passed = 0;
  for (const c of overdue) {
    try {
      await prisma.$transaction(async (tx) => {
        // Solo un proceso puede vencer este reclamo
        const res = await tx.prizeClaim.updateMany({
          where: { id: c.id, status: "OFFERED", claimDeadline: { lte: now } },
          data: { status: "EXPIRED", expiredAt: now },
        });
        if (res.count !== 1) return;
        await offerNext(tx, c.raffleId, c.rank + 1, { now });
        passed++;
      });
    } catch (e) {
      console.error(`[prize] no se pudo vencer el reclamo ${c.id}:`, e?.message || e);
    }
  }
  return { checked: overdue.length, passed };
}

/** Link de WhatsApp (wa.me) a partir del número guardado. Argentina por defecto. */
export function whatsappLink(phone, text = "") {
  let d = String(phone || "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = `549${d}`; // número argentino sin código de país
  if (d.length < 11 || d.length > 15) return null;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Premios del usuario: los que ganó y los que tiene que entregar como organizador. */
export async function listPrizesForUser(userId) {
  await expireOverdueClaims();

  const raffleSelect = {
    id: true, title: true, prizeTitle: true, prizeValue: true, prizeImage: true, imageUrl: true,
    ownerId: true, payoutStatus: true,
    owner: { select: { id: true, name: true, lastNameChange: true, whatsapp: true } },
  };

  const won = await prisma.prizeClaim.findMany({
    where: { userId },
    orderBy: { offeredAt: "desc" },
    include: { raffle: { select: raffleSelect } },
  });

  const toDeliver = await prisma.prizeClaim.findMany({
    where: { raffle: { ownerId: userId }, status: { in: ["OFFERED", "CLAIMED", "DELIVERED"] } },
    orderBy: { offeredAt: "desc" },
    include: { raffle: { select: raffleSelect } },
  });

  // WhatsApp de los ganadores (solo se comparte con su organizador después de reclamar)
  const winnerIds = [...new Set(toDeliver.map((c) => c.userId))];
  const winners = winnerIds.length
    ? await prisma.user.findMany({ where: { id: { in: winnerIds } }, select: { id: true, whatsapp: true } })
    : [];
  const winnerPhone = Object.fromEntries(winners.map((u) => [u.id, u.whatsapp]));

  const shareContact = (c) => ["CLAIMED", "DELIVERED"].includes(c.status);
  // Nombre público del organizador (el del perfil), no el de Google
  const cleanRaffle = ({ owner, ...r }) => ({ ...r, ownerName: owner ? publicName(owner) : null });
  const strip = ({ keyword, raffle, ...rest }) => ({ ...rest, raffle: cleanRaffle(raffle) }); // el organizador nunca ve la palabra

  return {
    asWinner: won.map((c) => ({
      ...strip(c),
      keyword: ["CLAIMED", "DELIVERED"].includes(c.status) ? c.keyword : null,
      contactWhatsapp: shareContact(c)
        ? whatsappLink(c.raffle.owner?.whatsapp, `Hola! Gané el sorteo "${c.raffle.title}" en Riftea. ¿Coordinamos la entrega?`)
        : null,
    })),
    asOrganizer: toDeliver.map((c) => ({
      ...strip(c),
      attemptsLeft: Math.max(0, MAX_KEYWORD_ATTEMPTS - c.keywordAttempts),
      contactWhatsapp: shareContact(c)
        ? whatsappLink(winnerPhone[c.userId], `Hola! Te escribo por el premio del sorteo "${c.raffle.title}" de Riftea. ¿Coordinamos la entrega?`)
        : null,
    })),
  };
}

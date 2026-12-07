// src/services/notify.service.js
// Avisos a todos los participantes de un sorteo (una notificación por persona,
// aunque tenga varios tickets). Nunca lanza: un aviso fallido no frena el sorteo.

import prisma from "@/lib/prisma";

/**
 * @param {object} db  prisma o la transacción en curso
 * @param {string} raffleId
 * @param {{ title: string, message: string, subtype: string, actionUrl?: string,
 *           type?: string, exceptUserIds?: string[] }} n
 */
export async function notifyRaffleParticipants(db = prisma, raffleId, n) {
  try {
    const parts = await db.participation.findMany({
      where: { raffleId, isActive: true },
      select: { ticket: { select: { userId: true } } },
    });
    const except = new Set(n.exceptUserIds || []);
    const userIds = [...new Set(parts.map((p) => p.ticket?.userId).filter(Boolean))].filter((u) => !except.has(u));
    if (userIds.length === 0) return 0;

    await db.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        type: n.type || "SYSTEM_ALERT",
        subtype: n.subtype,
        title: n.title,
        message: n.message,
        actionUrl: n.actionUrl || `/sorteo/${raffleId}`,
        isActionable: true,
        raffleId,
      })),
    });
    return userIds.length;
  } catch (e) {
    console.warn(`[notify] no se pudo avisar a los participantes de ${raffleId}:`, e?.message || e);
    return 0;
  }
}

export function fmtTimeAR(date) {
  try {
    return new Intl.DateTimeFormat("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(date));
  } catch {
    return "en breve";
  }
}

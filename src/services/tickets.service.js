// src/services/tickets.service.js
import prisma from "@/lib/prisma";
import { validateTicket } from "@/lib/crypto.server";
import { calcChancesFromAmount } from "@/lib/commerce";
import { createChanceBundles, createChances } from "@/lib/chance-bundle.server";
import { CHANCES_PER_TICKET } from "@/lib/chances";

// "1 ticket (5 chances)" o "2 tickets (6 chances)"; con menos de 5 dice solo las chances
function giftText(chances) {
  const t = Math.ceil(chances / CHANCES_PER_TICKET);
  if (chances < CHANCES_PER_TICKET) return `${chances} ${chances === 1 ? "chance" : "chances"}`;
  return `${t} ${t === 1 ? "ticket" : "tickets"} (${chances} chances)`;
}

/**
 * Servicio de gestión de tickets (creación, validación, uso, regalo).
 * Maneja tanto tickets genéricos como los emitidos tras compras aprobadas.
 */
export const TicketsService = {
  /**
   * Crea N tickets genéricos (sin rifa asignada).
   * @param {{ userId: string, quantity?: number }}
   * @returns {Promise<Array<{id:string, uuid:string, code:string, generatedAt:Date, userId:string, status:string}>>}
   */
  async createTickets({ userId, quantity = 1 }) {
    if (!userId) throw new Error("userId es requerido");

    const qty = Number.parseInt(quantity ?? 1, 10);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 50) {
      throw new Error("quantity debe ser un entero entre 1 y 50");
    }

    // Validar usuario
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new Error(`Usuario con ID ${userId} no encontrado`);

    // Crear tickets genéricos en una transacción (cada ticket = 5 chances)
    const items = await prisma.$transaction((tx) =>
      createChanceBundles(tx, userId, qty, {}, { id: true, uuid: true, code: true, generatedAt: true, userId: true, status: true, bundleCode: true, chanceIndex: true })
    );

    return items;
  },

  /** Genera 1 ticket manualmente (usado por admin/superadmin). */
  async generateTicket(userId, generatedBy = "system") {
    const [ticket] = await this.createTickets({ userId, quantity: 1 });

    // Notificación opcional
    try {
      await prisma.notification.create({
        data: {
          userId,
          title:
            generatedBy === "superadmin"
              ? "Ticket generado por superadmin"
              : "Nuevo ticket recibido",
          message:
            "Se generó un ticket genérico disponible para usar en cualquier sorteo.",
          type: "SYSTEM_ALERT",
        },
      });
    } catch (_) {}

    return ticket;
  },

  /** Verifica la propiedad y validez de un ticket */
  async verifyTicketOwnership(ticketUuid, userId) {
    const ticket = await prisma.ticket.findUnique({
      where: { uuid: ticketUuid },
      select: { uuid: true, code: true, hash: true, generatedAt: true, userId: true, raffleId: true },
    });
    if (!ticket) return { valid: false, error: "Ticket no encontrado" };
    if (ticket.userId !== userId)
      return { valid: false, error: "Ticket no pertenece al usuario" };

    const res = validateTicket(
      { uuid: ticket.uuid, hmac: ticket.hash, generatedAt: ticket.generatedAt },
      ticket.userId
    );
    if (!res.valid) return { valid: false, error: res.error || "Firma HMAC inválida" };

    return {
      valid: true,
      ticket: {
        uuid: ticket.uuid,
        code: ticket.code,
        createdAt: ticket.generatedAt,
        isGeneric: ticket.raffleId == null,
      },
    };
  },

  /** Lista tickets genéricos disponibles de un usuario */
  async getAvailableTicketsForUser(userId) {
    if (!userId) throw new Error("userId es requerido");
    return prisma.ticket.findMany({
      where: { userId, status: "AVAILABLE" },
      orderBy: { createdAt: "desc" },
      select: { id: true, uuid: true, code: true, generatedAt: true, status: true },
    });
  },

  /**
   * Chequea si un ticket se puede aplicar a una rifa.
   */
  async canApplyTicketToRaffle(ticketId, raffleId, userId) {
    if (!ticketId || !raffleId || !userId) {
      return { canUse: false, reason: "Parámetros incompletos" };
    }

    const [ticket, raffle] = await Promise.all([
      prisma.ticket.findUnique({
        where: { id: ticketId },
        select: {
          id: true,
          userId: true,
          raffleId: true,
          status: true,
          uuid: true,
          hash: true,
          generatedAt: true,
          isUsed: true,
        },
      }),
      prisma.raffle.findUnique({
        where: { id: raffleId },
        select: {
          id: true,
          status: true,
          endsAt: true,
          ownerId: true,
          maxParticipants: true,
          _count: { select: { participations: true } },
        },
      }),
    ]);

    if (!ticket) return { canUse: false, reason: "Ticket no encontrado" };
    if (ticket.userId !== userId)
      return { canUse: false, reason: "Este ticket no te pertenece" };

    const res = validateTicket(
      { uuid: ticket.uuid, hmac: ticket.hash, generatedAt: ticket.generatedAt },
      userId
    );
    if (!res.valid)
      return { canUse: false, reason: "Ticket inválido (firma HMAC inválida)" };

    if (!raffle) return { canUse: false, reason: "Rifa no encontrada" };
    if (!["PUBLISHED", "ACTIVE"].includes(raffle.status))
      return { canUse: false, reason: "Rifa no disponible" };
    if (raffle.endsAt && new Date() > new Date(raffle.endsAt))
      return { canUse: false, reason: "La rifa ya ha finalizado" };
    if (raffle.ownerId && raffle.ownerId === userId)
      return { canUse: false, reason: "El propietario no puede participar en su propia rifa" };
    if (raffle.maxParticipants && raffle._count.participations >= raffle.maxParticipants)
      return { canUse: false, reason: "La rifa alcanzó el límite máximo de participantes" };

    const usableStates = new Set(["AVAILABLE", "PENDING", "ACTIVE"]);
    if (!usableStates.has(ticket.status))
      return { canUse: false, reason: "El ticket no está disponible para usar" };
    if (ticket.raffleId)
      return { canUse: false, reason: "El ticket ya está asociado a una rifa" };
    if (ticket.isUsed) return { canUse: false, reason: "El ticket ya fue usado" };

    return { canUse: true };
  },

  /**
   * Aplica ticket genérico a una rifa: actualiza estado y crea Participation.
   */
  async applyTicketToRaffle(ticketId, raffleId, userId) {
    const compat = await this.canApplyTicketToRaffle(ticketId, raffleId, userId);
    if (!compat.canUse) throw new Error(compat.reason || "Ticket no disponible");

    const part = await prisma.$transaction(async (tx) => {
      await tx.ticket.update({
        where: { id: ticketId },
        data: { raffleId, status: "IN_RAFFLE", isUsed: true },
      });

      const created = await tx.participation.create({
        data: { raffleId, ticketId, isActive: true },
        include: {
          raffle: { select: { id: true, title: true, endsAt: true, ownerId: true } },
          ticket: { select: { id: true, code: true, uuid: true, raffleId: true } },
        },
      });

      try {
        if (created?.raffle?.ownerId && created.raffle.ownerId !== userId) {
          await tx.notification.create({
            data: {
              userId: created.raffle.ownerId,
              type: "SYSTEM_ALERT",
              title: "Nueva participación en tu sorteo",
              message: `Se agregó una participación en "${created.raffle.title}" con el ticket ${created.ticket.code}.`,
              raffleId,
              ticketId,
            },
          });
        }
      } catch (_) {}

      try {
        await tx.notification.create({
          data: {
            userId,
            title: "Ticket usado en sorteo",
            message: `Tu ticket ${created.ticket.code} fue usado en el sorteo "${created.raffle.title}"`,
            type: "SYSTEM_ALERT",
            raffleId,
          },
        });
      } catch (_) {}

      try {
        await tx.auditLog.create({
          data: {
            action: "USE_TICKET_IN_RAFFLE",
            userId,
            targetType: "ticket",
            targetId: ticketId,
            newValues: { ticketId, raffleId, ticketCode: created.ticket.code },
          },
        });
      } catch (_) {}

      return created;
    });

    return part;
  },

  /**
   * Emite ticket(s) de obsequio por una Purchase aprobada.
   * - Idempotente por purchaseId (ya no se duplica)
   * - Calcula cantidad según monto (1000 ARS = 1 ticket)
   */
  async issueGiftTicketForPurchase({ userId, purchaseId, notify = true, force = false }) {
    if (!userId || !purchaseId) throw new Error("userId y purchaseId son requeridos");

    // Traer la compra
    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      select: { id: true, userId: true, status: true, amount: true },
    });
    if (!purchase) return { created: false, reason: "Purchase no encontrada" };
    if (purchase.userId !== userId)
      return { created: false, reason: "Purchase no pertenece al usuario" };

    const st = String(purchase.status || "").toLowerCase();
    if (!force && st && st !== "approved" && st !== "aprobado") {
      return { created: false, reason: `Purchase no aprobada (status="${purchase.status}")` };
    }

    // Idempotencia: ¿ya existen tickets para esta compra?
    const existingTickets = await prisma.ticket.count({ where: { purchaseId } });
    if (existingTickets > 0) {
      return { created: false, reason: "Ya existen tickets para esta compra" };
    }

    // Calcular cuántos tickets corresponden
    // 1 chance cada $2.000; de a 5 forman un ticket (12.000 → un ticket de 5 y otro de 1)
    const numChances = calcChancesFromAmount(purchase.amount);
    const numTickets = Math.ceil(numChances / CHANCES_PER_TICKET);
    if (numChances <= 0)
      return { created: false, reason: "Monto insuficiente para emitir tickets" };

    const createdTickets = [];

    // Crear tickets en una transacción (cada ticket = 5 chances; evita duplicados simultáneos)
    await prisma.$transaction(async (tx) => {
      createdTickets.push(...(await createChances(tx, userId, numChances, { purchaseId, metodoPago: "GIFT" })));

      // Registrar auditoría
      await tx.auditLog.create({
        data: {
          action: "GIFT_TICKET_ISSUED",
          userId,
          targetType: "purchase",
          targetId: purchaseId,
          newValues: { purchaseId, ticketCount: numTickets, chanceCount: numChances },
        },
      });
    });

    // Notificación al usuario: una sola por compra, y si en los últimos 10 min ya hay
    // un aviso de tickets sin leer, se suma ahí ("Recibiste 3 tickets") en vez de crear otro.
    if (notify) {
      try {
        const recent = await prisma.notification.findFirst({
          where: {
            userId,
            subtype: "TICKET_GIFT_RECEIVED",
            read: false,
            createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, meta: true },
        });
        if (recent) {
          const prevCh = Number(recent.meta?.chances) || (Number(recent.meta?.quantity) || 0) * CHANCES_PER_TICKET;
          const totalCh = prevCh + numChances;
          await prisma.notification.update({
            where: { id: recent.id },
            data: {
              message: `Recibiste ${giftText(totalCh)} por tus compras.`,
              meta: { ...(recent.meta || {}), quantity: Math.ceil(totalCh / CHANCES_PER_TICKET), chances: totalCh },
              createdAt: new Date(),
            },
          });
          return { created: true, ticketCount: createdTickets.length };
        }
        await prisma.notification.create({
          data: {
            userId,
            type: "PURCHASE_CONFIRMATION",
            subtype: "TICKET_GIFT_RECEIVED",
            title: "🎁 ¡Tenés nuevos tickets de obsequio!",
            message: `Recibiste ${giftText(numChances)} por tu compra.`,
            actionUrl: "/mis-tickets",
            isActionable: true,
            targets: { purchaseId, quantity: numTickets },
            meta: { reason: "DigitalProductPurchaseApproved", quantity: numTickets, chances: numChances },
          },
        });
      } catch (e) {
        console.error("notifyGiftTicket failed (non-blocking)", e);
      }
    }

    return { created: true, ticketCount: createdTickets.length };
  },
};

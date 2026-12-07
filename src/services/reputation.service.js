// src/services/reputation.service.js
// Reputación del organizador, calculada con datos reales (no estrellitas):
// premios entregados con palabra clave, tiempo de entrega y entregas demoradas.
//
// Se muestra recién después de MIN_DELIVERIES entregas; antes es "Organizador nuevo".

import prisma from "@/lib/prisma";

export const MIN_DELIVERIES = 5;
const LATE_AFTER_DAYS = 30; // reclamado hace más de 30 días y sin entregar = demorado
const DAY = 24 * 60 * 60 * 1000;

export async function getOrganizerReputation(ownerId, { now = new Date() } = {}) {
  if (!ownerId) return null;

  const claims = await prisma.prizeClaim.findMany({
    where: { raffle: { ownerId }, status: { in: ["CLAIMED", "DELIVERED"] } },
    select: { status: true, claimedAt: true, deliveredAt: true },
  });

  const delivered = claims.filter((c) => c.status === "DELIVERED" && c.deliveredAt);
  const late = claims.filter(
    (c) => c.status === "CLAIMED" && c.claimedAt && now - new Date(c.claimedAt) > LATE_AFTER_DAYS * DAY
  ).length;

  const days = delivered
    .filter((c) => c.claimedAt)
    .map((c) => Math.max(0, (new Date(c.deliveredAt) - new Date(c.claimedAt)) / DAY));
  const avgDeliveryDays = days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null;

  const hasReputation = delivered.length >= MIN_DELIVERIES;
  return {
    deliveredCount: delivered.length,
    avgDeliveryDays: hasReputation ? avgDeliveryDays : null,
    lateCount: late,
    pendingCount: claims.length - delivered.length - late,
    hasReputation,
    minDeliveries: MIN_DELIVERIES,
    label: hasReputation
      ? `${delivered.length} premios entregados · entrega promedio ${formatDays(avgDeliveryDays)}`
      : delivered.length > 0
      ? `Organizador nuevo · ${delivered.length} ${delivered.length === 1 ? "entrega" : "entregas"}`
      : "Organizador nuevo",
  };
}

function formatDays(d) {
  if (d == null) return "—";
  if (d < 1) return "menos de 1 día";
  const n = Math.round(d);
  return `${n} ${n === 1 ? "día" : "días"}`;
}

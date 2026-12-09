// src/services/report.service.js
// Denuncias y soporte: se guardan y se avisa a todos los admins y superadmins.
import prisma from "@/lib/prisma";

const CATEGORIES = new Set(["general", "fraude", "premio", "contenido", "pago", "tecnico", "abuso", "otro"]);

const ALIASES = { technical: "tecnico", payment: "pago", abuse: "abuso", account: "general" };

export function cleanCategory(c) {
  const raw = String(c || "").toLowerCase();
  const v = ALIASES[raw] || raw;
  return CATEGORIES.has(v) ? v : "otro";
}

export async function createReport({ kind, category, subject, message, raffleId, userId, contactEmail }) {
  const text = String(message || "").trim().slice(0, 2000);
  if (text.length < 5) throw new Error("MESSAGE_TOO_SHORT");

  const report = await prisma.report.create({
    data: {
      kind: kind === "SUPPORT" ? "SUPPORT" : "RAFFLE",
      category: cleanCategory(category),
      subject: subject ? String(subject).trim().slice(0, 140) : null,
      message: text,
      raffleId: raffleId || null,
      userId: userId || null,
      contactEmail: contactEmail ? String(contactEmail).trim().slice(0, 160) : null,
    },
  });

  // Aviso a admins y superadmins (no bloquea si falla)
  try {
    const admins = await prisma.user.findMany({
      where: { role: { in: ["ADMIN", "SUPERADMIN"] } },
      select: { id: true },
    });
    if (admins.length) {
      await prisma.notification.createMany({
        data: admins.map((a) => ({
          userId: a.id,
          type: "SYSTEM_ALERT",
          subtype: kind === "SUPPORT" ? "SUPPORT_MESSAGE" : "RAFFLE_REPORTED",
          title: kind === "SUPPORT" ? "🛟 Nuevo mensaje de soporte" : "🚩 Sorteo denunciado",
          message: text.slice(0, 160),
          actionUrl: "/admin/reportes",
          raffleId: raffleId || null,
        })),
      });
    }
  } catch (e) {
    console.error("report notify error:", e);
  }
  return report;
}

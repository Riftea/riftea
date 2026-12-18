// Datos públicos de un contenido para la "tarjeta" que muestran WhatsApp, Facebook, X, etc.
// Solo contenidos aprobados y activos (listados o no listados: el link lo comparte quien quiere).
import prisma from "@/lib/prisma";
import { typeInfo } from "@/lib/product-catalog";
import { publicName, PUBLIC_USER_SELECT } from "@/lib/public-user";

export async function getProductShareData(id) {
  if (!id || typeof id !== "string" || id.length > 64) return null;
  try {
    const p = await prisma.product.findUnique({
      where: { id },
      select: {
        title: true,
        description: true,
        type: true,
        coverUrl: true,
        priceCents: true,
        isActive: true,
        listingStatus: true,
        seller: { select: PUBLIC_USER_SELECT },
      },
    });
    if (!p || !p.isActive || p.listingStatus !== "APPROVED" || p.type === "TICKET") return null;
    const t = typeInfo(p.type);
    const ticketPrice = Number(process.env.RAFFLES_TICKET_PRICE) || 0;
    const price = Math.round((Number(p.priceCents) || 0) / 100);
    return {
      title: p.title || "Contenido",
      description: String(p.description || "").replace(/\s+/g, " ").trim(),
      coverUrl: p.coverUrl || null,
      price,
      kind: t.short || t.label || "Contenido",
      icon: t.icon || "📦",
      tickets: ticketPrice > 0 ? Math.floor(price / ticketPrice) : 0,
      seller: p.seller ? publicName(p.seller) : null,
    };
  } catch {
    return null;
  }
}

export const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

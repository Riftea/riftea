// Calificaciones de contenido digital.
// Puede calificar (1 a 5) quien TIENE el contenido (comprado o regalado) y ya lo usó:
//  - PDF: leyó hasta la última hoja en el lector
//  - Juego: lo jugó
//  - Lo demás (imágenes, archivos, links): lo descargó o abrió el link
// El promedio se muestra en público recién con 5 calificaciones.
import prisma from "@/lib/prisma";
import { ACCESS_STATUSES } from "@/lib/purchase-access";

export const MIN_PUBLIC_REVIEWS = 5;
export const ENGAGEMENT_KINDS = ["READ_COMPLETE", "PLAYED", "DOWNLOADED"];

// Qué tiene que haber hecho para poder calificar
export function requiredKind(product) {
  const t = String(product?.type || "").toUpperCase();
  const path = String(product?.filePath || "");
  if (t === "GAME") return "PLAYED";
  if (/\.pdf$/i.test(path) && !product?.externalUrl) return "READ_COMPLETE";
  return "DOWNLOADED";
}

export async function hasProductAccess(userId, productId) {
  if (!userId || !productId) return false;
  const row = await prisma.purchaseItem.findFirst({
    where: { productId, purchase: { userId, status: { in: ACCESS_STATUSES } } },
    select: { id: true },
  });
  return !!row;
}

export async function recordEngagement(userId, productId, kind) {
  if (!userId || !productId || !ENGAGEMENT_KINDS.includes(kind)) return;
  try {
    await prisma.productEngagement.upsert({
      where: { productId_userId_kind: { productId, userId, kind } },
      create: { productId, userId, kind },
      update: {},
    });
  } catch {}
}

export function publicRating(p) {
  const count = Number(p?.ratingCount) || 0;
  if (count < MIN_PUBLIC_REVIEWS) return { count, avg: null };
  return { count, avg: Math.round(((Number(p.ratingSum) || 0) / count) * 10) / 10 };
}

// Moderación de contenido digital (admin y superadmin), igual que los sorteos.
// GET ?status=PENDING|REJECTED|APPROVED → lista (con link firmado para revisar el archivo)
// PUT { id, action: "approve" | "approve_unlisted" | "relist" | "reject", reason? }
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { PUBLIC_USER_SELECT, toPublicUser } from "@/lib/public-user";
import { signedUrl, downloadName } from "@/lib/private-storage";
import { isAdminUnlisted, unlistedNote, makeUnlistedReason, WHERE_ADMIN_UNLISTED, WHERE_APPROVED_LISTABLE } from "@/lib/listing-lock";

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  if (!session?.user?.id || (role !== "ADMIN" && role !== "SUPERADMIN")) return null;
  return session.user;
}

export async function GET(req) {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 403 });
  const st = (new URL(req.url).searchParams.get("status") || "PENDING").toUpperCase();
  const status = ["PENDING", "REJECTED", "APPROVED", "UNLISTED", "BLOCKED"].includes(st) ? st : "PENDING";
  // Bloqueados: solo el superadmin (los marca con admin_hidden:<id>)
  const marks = await prisma.setting.findMany({ where: { key: { startsWith: "admin_hidden:" } }, select: { key: true } });
  const blockedIds = marks.map((m) => m.key.slice("admin_hidden:".length));
  if (status === "BLOCKED" && String(me.role || "").toUpperCase() !== "SUPERADMIN") {
    return NextResponse.json({ ok: false, error: "Solo el superadmin" }, { status: 403 });
  }
  const statusWhere =
    status === "BLOCKED" ? { id: { in: blockedIds } }
    : status === "UNLISTED" ? WHERE_ADMIN_UNLISTED
    : status === "APPROVED" ? WHERE_APPROVED_LISTABLE
    : { listingStatus: status };
  const blocked = new Set(blockedIds);

  const rows = await prisma.product.findMany({
    where: { ...statusWhere, type: { not: "TICKET" } },
    orderBy: { updatedAt: status === "PENDING" ? "asc" : "desc" },
    take: 100,
    select: {
      id: true, title: true, description: true, type: true, category: true, ageRange: true,
      priceCents: true, coverUrl: true, previews: true, isPrivate: true, isActive: true,
      filePath: true, bonusFilePath: true, externalUrl: true, listingStatus: true, listingReason: true, listingLocked: true,
      createdAt: true, updatedAt: true,
      seller: { select: PUBLIC_USER_SELECT },
    },
  });

  const items = await Promise.all(
    rows.map(async ({ filePath, bonusFilePath, seller, ...p }) => ({
      ...p,
      adminUnlisted: isAdminUnlisted(p),
      blocked: blocked.has(p.id),
      listingReason: isAdminUnlisted(p) ? unlistedNote(p.listingReason) : p.listingReason,
      seller: seller ? toPublicUser(seller) : null,
      fileUrl: filePath ? await signedUrl(filePath, 900, { name: downloadName(p.title, filePath) }).catch(() => null) : null,
      bonusUrl: bonusFilePath ? await signedUrl(bonusFilePath, 900, { name: downloadName(`${p.title} - Bonus`, bonusFilePath) }).catch(() => null) : null,
    }))
  );
  return NextResponse.json({ ok: true, items });
}

export async function PUT(req) {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "").trim();
  const action = String(body.action || "");
  if (!id || !["approve", "approve_unlisted", "relist", "reject"].includes(action)) {
    return NextResponse.json({ ok: false, error: "Datos inválidos" }, { status: 400 });
  }
  const reason = String(body.reason || "").trim().slice(0, 500);
  if (action === "reject" && !reason) {
    return NextResponse.json({ ok: false, error: "Escribí el motivo del rechazo." }, { status: 400 });
  }

  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, title: true, sellerId: true, listingStatus: true, isPrivate: true } });
  if (!product) return NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });

  const approved = action !== "reject";
  const unlisted = action === "approve_unlisted";
  const relist = action === "relist";
  await prisma.product.update({
    where: { id },
    data: {
      listingStatus: approved ? "APPROVED" : "REJECTED",
      listingReviewedBy: me.id,
      listingReviewedAt: new Date(),
      listingReason: unlisted ? makeUnlistedReason(reason) : approved ? null : reason,
      listingLocked: unlisted,
      ...(unlisted ? { isPrivate: true } : relist ? { isPrivate: false } : {}),
    },
  });

  // Aviso al vendedor y registro (best-effort)
  try {
    if (product.sellerId) {
      await prisma.notification.create({
        data: {
          userId: product.sellerId,
          type: "SYSTEM_ALERT",
          title: unlisted ? "Contenido aprobado (sin listar)" : relist ? "Contenido listado" : approved ? "Contenido aprobado" : "Contenido rechazado",
          message: unlisted
            ? `"${product.title}" fue aprobado, pero no va a aparecer en el marketplace. Se puede comprar con el link: compartilo vos.${reason ? ` Motivo: ${reason}` : ""}`
            : relist
            ? `"${product.title}" ya aparece en el marketplace.`
            : approved
            ? `"${product.title}" fue aprobado y ya se puede comprar.`
            : `"${product.title}" fue rechazado. Motivo: ${reason}`,
          actionUrl: approved ? `/marketplace/${product.id}` : `/ventas/publicar?id=${product.id}`,
        },
      });
    }
    await prisma.auditLog.create({
      data: {
        action: unlisted ? "product_approve_unlisted" : relist ? "product_relist" : approved ? "product_approve_listing" : "product_reject_listing",
        userId: me.id,
        targetType: "product",
        targetId: id,
        oldValues: { listingStatus: product.listingStatus },
        newValues: { listingStatus: approved ? "APPROVED" : "REJECTED", reason: approved && !unlisted ? null : reason, ...(unlisted ? { isPrivate: true } : relist ? { isPrivate: false } : {}) },
      },
    });
  } catch (e) {
    console.warn("moderación de producto: aviso/registro falló (ignorado)", e?.message || e);
  }

  return NextResponse.json({ ok: true });
}

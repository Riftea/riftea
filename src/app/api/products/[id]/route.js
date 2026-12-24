// src/app/api/products/[id]/route.js
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { isAdminUnlisted, unlistedNote, LOCKED_MSG } from "@/lib/listing-lock";
import { getShots, saveShots } from "@/lib/game-shots.server";
import { cleanShots } from "@/lib/game-shots";
import { titleCase } from "@/lib/title-case";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { PUBLIC_USER_SELECT, toPublicUser } from "@/lib/public-user";
import { isValidType, isValidCategory, AGE_RANGES, sanitizePreviews, ADMIN_ONLY_TYPES } from "@/lib/product-catalog";
import { Prisma } from "@prisma/client";
import { isOwnPrivatePath, checkPrivateFile } from "@/lib/private-storage";
import { normalizeExternalUrl, externalLabel, EXTERNAL_HOSTS_TEXT } from "@/lib/external-link";
import { productRuleError } from "@/lib/product-rules";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { publicRating } from "@/lib/reviews.server";

// Helpers
function str(v, max = 1000) {
  return String(v ?? '').trim().slice(0, max);
}
function toInt(v, def = 0) {
  const n = parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : def;
}

/* ===================== GET ===================== */
// GET /api/products/:id → devuelve un producto
export async function GET(_req, { params }) {
  try {
    const id = String((await params)?.id || "");
    if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

    const product = await prisma.product.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        title: true,
        description: true,
        priceCents: true,
        ratingSum: true,
        ratingCount: true,
        currency: true,
        isActive: true,
        filePath: true,
        bonusFilePath: true,
        externalUrl: true,
        sellerId: true,
        createdAt: true,
        updatedAt: true,
        coverUrl: true,
        category: true,
        ageRange: true,
        previews: true,
        isPrivate: true,
        listingStatus: true,
        listingReason: true,
        listingLocked: true,
        seller: { select: PUBLIC_USER_SELECT },
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    // La ruta del archivo privado solo la ven el vendedor y los admins
    const session = await getServerSession(authOptions);
    const role = String(session?.user?.role || "").toUpperCase();
    const canSeeFiles = session?.user?.id === product.sellerId || role === "ADMIN" || role === "SUPERADMIN";
    // Sin aprobar: solo lo ven el vendedor y los admins (para el resto no existe)
    if (product.listingStatus !== "APPROVED" && !canSeeFiles) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    // Oculto o retirado: para el público no existe (quien lo compró lo sigue usando desde Mis compras)
    if (!product.isActive && !canSeeFiles) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    if (!canSeeFiles) delete product.listingReason;
    else if (isAdminUnlisted(product)) {
      product.listingLocked = true;
      product.listingLockedNote = unlistedNote(product.listingReason);
      product.listingReason = null;
    } else if (canSeeFiles) product.listingLocked = false;
    if (!canSeeFiles) delete product.listingLocked;
    // Datos para la ficha: formato del archivo, si trae bonus, vendedor público y ventas
    const ext = (product.filePath || "").split(".").pop()?.toUpperCase() || null;
    product.fileFormat = product.filePath && ext && ext.length <= 5 ? ext : null;
    product.rating = publicRating(product);
    delete product.ratingSum;
    product.playable = String(product.type || "").toUpperCase() === "GAME" && /^HTML?$/.test(ext || "");
    // Entrega por link: se muestra el servicio (Mega, Drive…), el link solo lo ve el vendedor/admin
    product.deliveryLink = product.externalUrl ? externalLabel(product.externalUrl) : null;
    product.hasBonus = !!product.bonusFilePath;
    product.shots = String(product.type || "").toUpperCase() === "GAME" ? await getShots(id) : [];
    product.seller = product.seller ? toPublicUser(product.seller) : null;
    product.salesCount = await prisma.purchaseItem
      .count({ where: { productId: id, purchase: { status: { in: ["approved", "paid"] } } } })
      .catch(() => 0);

    if (!canSeeFiles) {
      delete product.filePath;
      delete product.bonusFilePath;
      delete product.externalUrl;
    }

    return NextResponse.json(product, { status: 200 });
  } catch (err) {
    console.error("GET /api/products/[id] error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

/* ===================== PATCH ===================== */
// PATCH /api/products/:id → actualizar campos
export async function PATCH(req, { params }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id)
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });

    const id = String((await params)?.id || "");
    if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

    // Verificamos ownership
    const existing = await prisma.product.findUnique({
      where: { id },
      select: {
        sellerId: true, type: true, priceCents: true, filePath: true, bonusFilePath: true, externalUrl: true, listingStatus: true, listingReason: true, listingLocked: true, isPrivate: true,
        title: true, description: true, coverUrl: true, previews: true, category: true, ageRange: true,
      },
    });
    const isSuperPatch = String(session.user.role || "").toUpperCase() === "SUPERADMIN";
    if (!existing || (existing.sellerId !== session.user.id && !isSuperPatch)) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const data = {};
    if (body.coverUrl !== undefined) {
      const c = str(body.coverUrl, 512) || null;
      if (c && !/^(\/uploads\/|https:\/\/)/.test(c)) return NextResponse.json({ error: "Tapa inválida." }, { status: 400 });
      data.coverUrl = c;
    }
    if (body.category !== undefined) {
      const c = str(body.category, 32) || null;
      if (c && !isValidCategory(c)) return NextResponse.json({ error: "Categoría inválida." }, { status: 400 });
      data.category = c;
    }
    if (body.ageRange !== undefined) {
      const a = str(body.ageRange, 8) || null;
      if (a && !AGE_RANGES.includes(a)) return NextResponse.json({ error: "Edad inválida." }, { status: 400 });
      data.ageRange = a;
    }
    // Al editar el contenido (formulario completo) la clasificación por edad es obligatoria, como el título
    if (body.title != null && !(data.ageRange ?? (body.ageRange === undefined ? existing.ageRange : null))) {
      return NextResponse.json({ error: "Elegí la clasificación por edad." }, { status: 400 });
    }
    if (body.previews !== undefined) {
      const prev = sanitizePreviews(body.previews);
      if (prev.error) return NextResponse.json({ error: prev.error }, { status: 400 });
      data.previews = prev.value ?? Prisma.JsonNull;
    }
    if (body.type != null && !isValidType(body.type)) {
      return NextResponse.json({ error: "Tipo de contenido inválido." }, { status: 400 });
    }
    {
      const role = String(session.user.role || "").toUpperCase();
      const nextType = String(body.type ?? existing.type ?? "").toUpperCase();
      if (ADMIN_ONLY_TYPES.includes(nextType) && role !== "ADMIN" && role !== "SUPERADMIN") {
        return NextResponse.json({ error: "Los juegos por ahora los publica solo el equipo de Riftea." }, { status: 403 });
      }
    }
    if (typeof body.isActive === "boolean") {
      // Si lo ocultó el superadmin, el vendedor no lo puede volver a activar
      if (body.isActive && !isSuperPatch) {
        const lock = await prisma.setting.findUnique({ where: { key: `admin_hidden:${id}` } }).catch(() => null);
        if (lock) return NextResponse.json({ error: "Este contenido lo ocultó Riftea. Escribinos si querés revisarlo." }, { status: 403 });
      }
      data.isActive = body.isActive;
    }
    if (typeof body.isPrivate === "boolean") {
      // "Sin listar" por la moderación: el vendedor no puede volver a hacerlo público
      if (body.isPrivate === false && existing.isPrivate && isAdminUnlisted(existing) && !isSuperPatch) {
        return NextResponse.json({ error: LOCKED_MSG, code: "LISTING_LOCKED" }, { status: 403 });
      }
      data.isPrivate = body.isPrivate;
    }
    if (body.title != null) data.title = titleCase(str(body.title, 160));
    if (body.description != null) data.description = str(body.description, 4000) || null;
    if (body.type != null) data.type = str(body.type, 32).toUpperCase();
    if (body.priceCents != null) data.priceCents = toInt(body.priceCents);
    if (body.currency != null) data.currency = str(body.currency, 8) || "ARS";
    if (body.filePath !== undefined) data.filePath = str(body.filePath, 512) || null;
    if (body.bonusFilePath !== undefined) data.bonusFilePath = str(body.bonusFilePath, 512) || null;
    if (body.externalUrl !== undefined) {
      const raw = str(body.externalUrl, 1000);
      if (raw) {
        const ext = normalizeExternalUrl(raw);
        if (!ext) return NextResponse.json({ error: `El link tiene que empezar con https:// y ser de ${EXTERNAL_HOSTS_TEXT}.` }, { status: 400 });
        data.externalUrl = ext.url;
        data.filePath = null; // con link no hay archivo principal
      } else {
        data.externalUrl = null;
      }
    }
    // Un archivo nuevo tiene que haberlo subido el dueño del producto (se acepta dejar el que ya estaba)
    for (const k of ["filePath", "bonusFilePath"]) {
      const v = data[k];
      if (v && v !== existing[k] && !isOwnPrivatePath(v, existing.sellerId)) {
        return NextResponse.json({ error: "Archivo inválido: volvé a subirlo." }, { status: 400 });
      }
      if (v && v !== existing[k]) {
        const fileError = await checkPrivateFile(v);
        if (fileError) return NextResponse.json({ error: fileError }, { status: 400 });
      }
    }

    if (data.type !== undefined || data.priceCents !== undefined) {
      const ruleError = productRuleError({
        type: data.type ?? existing.type,
        priceCents: data.priceCents ?? existing.priceCents,
      });
      if (ruleError) return NextResponse.json({ error: ruleError }, { status: 400 });
    }

    // Si el vendedor cambia lo que se vende o cómo se muestra, vuelve a revisión de un admin
    // (cambiar solo la visibilidad o pausarlo no hace falta revisarlo; el superadmin no pasa por revisión)
    const CONTENT_KEYS = ["title", "description", "coverUrl", "filePath", "bonusFilePath", "externalUrl", "previews", "type", "category", "ageRange", "priceCents"];
    // Solo cuenta si el valor cambió de verdad (el formulario manda todo aunque no lo toques)
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const changedContent = CONTENT_KEYS.some((k) => {
      if (data[k] === undefined) return false;
      const next = k === "previews" && data[k] === Prisma.JsonNull ? null : data[k];
      return !same(next, existing[k]);
    });
    if (changedContent && !isSuperPatch && existing.listingStatus !== "PENDING") {
      data.listingStatus = "PENDING";
      // Si estaba "sin listar" por la moderación, queda la marca para que el admin lo vea al revisar
      data.listingReason = isAdminUnlisted(existing) ? existing.listingReason : null;
    }

    // Capturas del juego (se guardan aparte, no vuelven a revisión)
    if (body.shots !== undefined) {
      const sh = cleanShots(body.shots);
      if (sh.error) return NextResponse.json({ error: sh.error }, { status: 400 });
      await saveShots(id, sh.value);
    }

    const updated = await prisma.product.update({
      where: { id },
      data,
      select: { id: true, isActive: true, listingStatus: true, isPrivate: true },
    });

    return NextResponse.json({ ok: true, product: updated });
  } catch (err) {
    console.error("PATCH /api/products/[id] error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

/* ===================== DELETE ===================== */
// DELETE /api/products/:id → borrar producto
export async function DELETE(_req, { params }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id)
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });

    const id = String((await params)?.id || "");
    if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

    const existing = await prisma.product.findUnique({
      where: { id },
      select: { sellerId: true, items: { select: { id: true }, take: 1 } },
    });
    const isSuper = String(session.user.role || "").toUpperCase() === "SUPERADMIN";
    if (!existing || (existing.sellerId !== session.user.id && !isSuper)) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
    if (existing.items?.length) {
      // Con compras: se retira de Riftea pero se conserva el historial de ventas,
      // y quien ya lo compró lo sigue pudiendo descargar.
      await prisma.product.update({ where: { id }, data: { isActive: false } });
      return NextResponse.json({ ok: true, archived: true });
    }

    await prisma.product.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/products/[id] error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

export const runtime = 'nodejs';
// app/api/raffles/route.js
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { parseVideoUrl } from "@/lib/video-embed";
import { titleCase } from "@/lib/title-case";
import { notifyFollowersNewRaffle } from "@/services/follow.service";
import { isAdminUnlisted, makeUnlistedReason, WHERE_ADMIN_UNLISTED, WHERE_APPROVED_LISTABLE, LOCKED_MSG } from "@/lib/listing-lock";
import { SERVICE_CATEGORY, parseServiceZone } from "@/lib/service-zone";
import { checkPromo, consumePromo, describePromo } from "@/services/promo.service";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { PUBLIC_USER_SELECT, toPublicUser } from "@/lib/public-user";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import {
  TICKET_PRICE,
  POT_CONTRIBUTION_PER_TICKET,
  potForRaffle,
} from "@/lib/ticket.server";

/* =======================
   Helpers
   ======================= */

function isAdminish(role) {
  const r = String(role || "").toUpperCase();
  return r === "ADMIN" || r === "SUPERADMIN";
}

// Valida fechas
function validateDates(startsAt, endsAt) {
  const now = new Date();
  const endDate = endsAt ? new Date(endsAt) : null;
  const startDate = startsAt ? new Date(startsAt) : null;

  if (endDate && isNaN(endDate.getTime())) {
    return { valid: false, error: "Fecha de finalización inválida" };
  }
  if (startDate && isNaN(startDate.getTime())) {
    return { valid: false, error: "Fecha de inicio inválida" };
  }
  if (endDate && endDate <= now) {
    return { valid: false, error: "La fecha de finalización debe ser futura" };
  }
  if (startDate && startDate <= now) {
    return { valid: false, error: "La fecha de inicio debe ser futura" };
  }
  if (startDate && endDate && startDate >= endDate) {
    return {
      valid: false,
      error: "La fecha de inicio debe ser anterior a la fecha de finalización",
    };
  }

  return { valid: true, startDate, endDate };
}

// Normaliza "regla en miles"
function normalizePrizeValue(raw) {
  if (raw === null || raw === undefined) return null;
  let n = Number.isFinite(raw) ? Math.trunc(raw) : NaN;
  if (!Number.isFinite(n)) {
    const cleaned = String(raw).replace(/[^\d]/g, "");
    n = cleaned ? parseInt(cleaned, 10) : NaN;
  }
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1000 ? n * 1000 : n;
}

/**
 * Normaliza URLs de imagen permitidas.
 * Acepta:
 * - Local dev:            /uploads/...
 * - Vercel Blob público:  *.public.blob.vercel-storage.com
 * - Supabase Storage pub: /storage/v1/object/public/...
 */
function normalizeImageUrl(u) {
  if (!u) return null;
  const s = String(u).trim();

  // Local (desarrollo)
  if (s.startsWith("/uploads/")) return s;

  // Vercel Blob público
  if (s.startsWith("https://") && s.includes(".public.blob.vercel-storage.com")) {
    return s;
  }

  // Supabase Storage público (opcional)
  if (s.startsWith("https://") && s.includes("/storage/v1/object/public/")) {
    return s;
  }

  return null;
}

/** Valida formatos típicos de YouTube */
function isValidYouTubeUrl(u = "") {
  try {
    const url = new URL(u);
    if (!/^(www\.)?(youtube\.com|youtu\.be)$/i.test(url.hostname)) return false;
    if (url.hostname.includes("youtu.be")) return url.pathname.slice(1).length > 0;
    if (url.pathname === "/watch") return !!url.searchParams.get("v");
    if (/^\/(live|shorts)\/[A-Za-z0-9_-]+$/.test(url.pathname)) return true;
    return false;
  } catch {
    return false;
  }
}

/** Etiquetas legibles para motivos tipificados (solo para mensajes/notas) */
function reasonLabel(code) {
  const map = {
    IMAGE_QUALITY: "Mejorar imagen",
    DESCRIPTION_CLARITY: "Mejorar descripción",
    PROHIBITED_ITEM: "Contenido no permitido",
    REVIEW_CONDITIONS: "Revisar condiciones",
    OTHER: "Otro",
  };
  return map[String(code || "").toUpperCase()] || "Otro";
}

/* =======================
   POST: Crear rifa (incluye youtubeUrl, freeShipping, minTickets*)
   ======================= */

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: "No autorizado. Debes iniciar sesión.", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true, role: true, image: true, payoutAccount: true },
    });
    if (!dbUser) {
      return NextResponse.json(
        { error: "Usuario no encontrado en la base de datos", code: "USER_NOT_FOUND" },
        { status: 400 }
      );
    }

    // Para organizar hace falta dónde cobrar (CBU/CVU o alias). Los admins no.
    if (!isAdminish(String(dbUser.role || "")) && !dbUser.payoutAccount) {
      return NextResponse.json(
        {
          error: "Antes de organizar un sorteo cargá tu CBU/CVU o alias en Mi Perfil → Datos de cobro.",
          code: "PAYOUT_REQUIRED",
        },
        { status: 428 }
      );
    }

    const body = await request.json();
    const {
      title,
      description,
      prizeValue,        // requerido
      participantGoal,   // opcional
      startsAt,          // opcional (si viene => PUBLISHED; si no => ACTIVE)
      endsAt,            // opcional
      imageUrl,          // opcional (local /uploads/*.webp, Vercel Blob o Supabase público)

      // nombres alternativos de categoría (front puede mandar prizeCategory)
      category,
      prizeCategory,

      // ⏱ Fecha límite que se sortea igual / 📍 zona del servicio
      drawAtDeadline,
      singleParticipantOk,
      serviceZone,
      serviceLat,
      serviceLng,
      serviceRadiusKm,

      // Visibilidad actual (checkbox): true = NO LISTADO (por link), false = LISTADO (público, requiere aprobación)
      isPrivate,

      // Código amigo (opcional)
      promoCode,

      // UX (afectan el mínimo requerido)
      minTicketsPerParticipant,
      minTicketsIsMandatory,

      // 🚚 Envío / 📺 Video (metadatos)
      freeShipping,
      youtubeUrl,

      // 🔁 Loop: cuántas vueltas en total (1 = sin loop, máximo 10)
      loopTotal,
    } = body ?? {};

    const normalizedCategory =
      (typeof prizeCategory === "string" && prizeCategory.trim()) ||
      (typeof category === "string" && category.trim()) || null;

    if (!title?.trim()) {
      return NextResponse.json(
        { error: "El título es requerido", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }
    if (!description?.trim()) {
      return NextResponse.json(
        { error: "La descripción no puede estar vacía", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    const prizeValueInt = normalizePrizeValue(prizeValue);
    if (!prizeValueInt || prizeValueInt < 1000) {
      return NextResponse.json(
        { error: "El valor del premio es obligatorio y debe ser un entero ≥ 1000", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    // Si hay fechas, validarlas
    let processedStartDate = null;
    let processedEndDate = null;
    if (startsAt || endsAt) {
      const dateValidation = validateDates(startsAt, endsAt);
      if (!dateValidation.valid) {
        return NextResponse.json(
          { error: dateValidation.error, code: "VALIDATION_ERROR" },
          { status: 400 }
        );
      }
      processedStartDate = dateValidation.startDate;
      processedEndDate = dateValidation.endDate;
    }

    // === Código amigo: cambia cuánto de cada ticket va al premio ===
    let promo = null;
    if (promoCode && String(promoCode).trim()) {
      const chk = await checkPromo(promoCode, session.user.id);
      if (!chk.ok) {
        return NextResponse.json({ error: chk.error, code: "PROMO_INVALID" }, { status: 400 });
      }
      promo = chk.promo;
    }
    const potPerTicket = promo ? promo.potPerTicket : POT_CONTRIBUTION_PER_TICKET;

    // === Mínimo requerido considerando "mínimo de tickets por participación (obligatorio)" ===
    const baseTicketsNeeded = Math.ceil(prizeValueInt / potPerTicket);

    const minTicketsPP =
      Number.isFinite(Number(minTicketsPerParticipant)) && Number(minTicketsPerParticipant) > 0
        ? Math.floor(Number(minTicketsPerParticipant))
        : 1;

    const isMandatory = Boolean(minTicketsIsMandatory);
    const divisor = isMandatory ? Math.max(1, minTicketsPP) : 1;

    // Mínimo de participantes “real” si la regla es obligatoria
    const minParticipants = Math.ceil(baseTicketsNeeded / divisor);

    let maxParticipants = minParticipants;
    if (
      participantGoal !== undefined &&
      participantGoal !== null &&
      String(participantGoal).trim() !== ""
    ) {
      const goalInt = Math.trunc(Number(participantGoal));
      if (!Number.isFinite(goalInt) || goalInt < minParticipants) {
        return NextResponse.json(
          { error: `El objetivo de participantes debe ser un entero ≥ ${minParticipants}`, code: "VALIDATION_ERROR" },
          { status: 400 }
        );
      }
      maxParticipants = goalInt;
    }

    // Aceptar imagen local/Vercel Blob/Supabase
    const finalImageUrl = normalizeImageUrl(imageUrl);

    // youtube opcional
    const finalYoutubeUrl = youtubeUrl ? String(youtubeUrl).trim() : null;
    const videoCheck = finalYoutubeUrl ? parseVideoUrl(finalYoutubeUrl) : null;
    if (videoCheck?.error) {
      return NextResponse.json(
        { error: videoCheck.error, code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    // Loop (opcional): 2 a 10 vueltas
    let loopTotalInt = null;
    if (loopTotal !== undefined && loopTotal !== null && loopTotal !== "") {
      const n = Math.trunc(Number(loopTotal));
      if (!Number.isFinite(n) || n < 1 || n > 10) {
        return NextResponse.json(
          { error: "Las repeticiones deben ser entre 1 y 10", code: "VALIDATION_ERROR" },
          { status: 400 }
        );
      }
      loopTotalInt = n > 1 ? n : null;
    }

    // ⏱ "Me arriesgo": necesita fecha límite
    const drawAtDeadlineFlag = Boolean(drawAtDeadline);
    if (drawAtDeadlineFlag && !processedEndDate) {
      return NextResponse.json(
        { error: "Elegí la fecha y hora en que se sortea.", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    // 📍 Servicios: zona obligatoria
    let zoneData = {};
    if (normalizedCategory === SERVICE_CATEGORY) {
      const z = parseServiceZone({ serviceZone, serviceLat, serviceLng, serviceRadiusKm });
      if (!z.ok) return NextResponse.json({ error: z.error, code: "VALIDATION_ERROR" }, { status: 400 });
      zoneData = z.data;
    }

    // Estado de sorteo
    const initialStatus = processedStartDate ? "PUBLISHED" : "ACTIVE";
    // Todo sorteo nuevo (público o por link) queda EN REVISIÓN hasta que un admin lo apruebe.
    // Mientras tanto no acepta participaciones (ver participate/route.js).
    const isPrivateFlag = Boolean(isPrivate);
    const listingStatus = "PENDING";

    let raffle;
    try {
      raffle = await prisma.$transaction(async (tx) => {
      if (promo) await consumePromo(tx, promo);
      return tx.raffle.create({
        data: {
          ...(promo ? { potContributionPerTicket: promo.potPerTicket, promoCodeId: promo.id } : {}),
          title: titleCase(title),
          description: description.trim(),
          prizeValue: prizeValueInt,
          maxParticipants,
          startsAt: processedStartDate,
          endsAt: processedEndDate,
          imageUrl: finalImageUrl,
          youtubeUrl: finalYoutubeUrl,
          prizeCategory: normalizedCategory,
          status: initialStatus,
          publishedAt: new Date(),
          ownerImage: dbUser.image || (session.user?.image || null),
          isPrivate: isPrivateFlag,
          listingStatus,
          // persistencia nueva:
          freeShipping: normalizedCategory === SERVICE_CATEGORY ? false : Boolean(freeShipping),
          drawAtDeadline: drawAtDeadlineFlag,
          singleParticipantOk: drawAtDeadlineFlag && Boolean(singleParticipantOk),
          ...zoneData,
          minTicketsPerParticipant: minTicketsPP,
          minTicketsIsMandatory: isMandatory,
          ...(loopTotalInt ? { loopTotal: loopTotalInt, loopIndex: 1 } : {}),
          owner: { connect: { id: dbUser.id } },
        },
        include: {
          owner: {
            select: { id: true, name: true, email: true, image: true, role: true },
          },
          _count: { select: { tickets: true, participations: true } },
        },
      });
      });
    } catch (createError) {
      if (createError?.message === "PROMO_EXHAUSTED") {
        return NextResponse.json({ error: "Ese código se terminó justo ahora.", code: "PROMO_INVALID" }, { status: 409 });
      }
      console.error("Error en creación de rifa:", createError);
      throw createError;
    }

    // audit log (best-effort)
    try {
      await prisma.auditLog.create({
        data: {
          action: "create_raffle",
          userId: dbUser.id,
          targetType: "raffle",
          targetId: raffle.id,
          newValues: {
            title: raffle.title,
            prizeValue: raffle.prizeValue,
            maxParticipants: raffle.maxParticipants,
            status: raffle.status,
            isPrivate: raffle.isPrivate,
            prizeCategory: raffle.prizeCategory || null,
            listingStatus: raffle.listingStatus,
            freeShipping: raffle.freeShipping,
            youtubeUrl: raffle.youtubeUrl || null,
            minTicketsPerParticipant: raffle.minTicketsPerParticipant ?? null,
            minTicketsIsMandatory: raffle.minTicketsIsMandatory ?? false,
          },
        },
      });
    } catch (e) {
      console.warn("auditLog create failed (ignored):", e?.message || e);
    }

    // notificación (best-effort)
    try {
      await prisma.notification.create({
        data: {
          userId: dbUser.id,
          type: "SYSTEM_ALERT",
          title: "Rifa creada",
          message:
            raffle.listingStatus === "PENDING"
              ? `Tu rifa "${raffle.title}" fue creada. Está pendiente de aprobación para ser listada públicamente.`
              : `Tu rifa "${raffle.title}" fue creada como "no listada" (acceso por link).`,
          raffleId: raffle.id,
        },
      });
    } catch (e) {
      console.warn("notification create failed (ignored):", e?.message || e);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Rifa creada exitosamente",
        raffle,
        meta: {
          ticketPrice: TICKET_PRICE,
          potContributionPerTicket: potPerTicket,
          promo: promo ? describePromo(promo) : null,
          baseTicketsNeeded,
          minTicketsPerParticipant: minTicketsPP,
          minTicketsIsMandatory: isMandatory,
          minParticipants,
        },
        code: "RAFFLE_CREATED",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating raffle:", error);

    if (error?.code === "P2002") {
      return NextResponse.json(
        { error: "Ya existe una rifa con datos similares", code: "DUPLICATE_ERROR" },
        { status: 409 }
      );
    }
    if (error?.code === "P2003") {
      return NextResponse.json(
        { error: "Usuario no encontrado", code: "USER_NOT_FOUND" },
        { status: 400 }
      );
    }
    if (error?.code === "P2025") {
      return NextResponse.json(
        { error: "Registro no encontrado", code: "RECORD_NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        error: "Error interno del servidor",
        code: "INTERNAL_SERVER_ERROR",
        details:
          process.env.NODE_ENV === "development"
            ? String(error.message || error)
            : undefined,
      },
      { status: 500 }
    );
  }
}

/* =======================
   GET: Listar rifas (incluye moderación + metadatos nuevos)
   ======================= */

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const sp = url.searchParams;

    const page = Math.max(1, parseInt(sp.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(sp.get("limit") || "10", 10)));
    const skip = (page - 1) * limit;

    const status = sp.get("status");
    const ownerIdParam = sp.get("ownerId");
    const search = sp.get("search") || sp.get("q") || "";

    const mine = sp.get("mine") === "1" || sp.get("mine") === "true";
    const asUserParam = (sp.get("asUser") || "").trim();
    const includePrivate =
      sp.get("includePrivate") === "1" || sp.get("includePrivate") === "true";

    const listingStatusFilter = (sp.get("listingStatus") || "").toUpperCase(); // PENDING|APPROVED|REJECTED

    const sortBy = (sp.get("sortBy") || "createdAt").toLowerCase();
    const order = (sp.get("order") || "desc").toLowerCase() === "asc" ? "asc" : "desc";

    const session = await getServerSession(authOptions);
    const userId = session?.user?.id || null;
    const role = String(session?.user?.role || "").toUpperCase();
    const isSuperAdmin = role === "SUPERADMIN";
    const isAdmin = isAdminish(role);

    const where = {};
    const impersonating = isSuperAdmin && !!asUserParam;
    // Panel de moderación: todos los sorteos (listados o no) según la pestaña
    const moderation = isAdmin && (sp.get("moderation") === "1");

    if (moderation) {
      if (listingStatusFilter === "UNLISTED") Object.assign(where, WHERE_ADMIN_UNLISTED);
      else if (listingStatusFilter === "APPROVED") Object.assign(where, WHERE_APPROVED_LISTABLE);
      else where.listingStatus = ["PENDING", "REJECTED"].includes(listingStatusFilter) ? listingStatusFilter : "PENDING";
    } else if (impersonating) {
      where.ownerId = asUserParam;
      if (!includePrivate) where.isPrivate = false;
      if (listingStatusFilter && ["PENDING","APPROVED","REJECTED"].includes(listingStatusFilter)) {
        where.listingStatus = listingStatusFilter;
      }
    } else if (mine) {
      if (!userId) {
        return NextResponse.json(
          { error: "No autorizado. Debes iniciar sesión.", code: "UNAUTHORIZED" },
          { status: 401 }
        );
      }
      where.ownerId = userId;
      if (listingStatusFilter && ["PENDING","APPROVED","REJECTED"].includes(listingStatusFilter)) {
        where.listingStatus = listingStatusFilter;
      }
    } else {
      // Listado público (Explorar): solo rifas no privadas y APROBADAS
      where.isPrivate = false;
      where.listingStatus = "APPROVED";
      // Perfiles privados: sus sorteos no salen en los listados (solo por link)
      if (!ownerIdParam) where.owner = { storePrivate: false };

      if (!status) {
        where.status = { in: ["PUBLISHED", "ACTIVE", "READY_TO_DRAW", "FINISHED", "COMPLETED"] };
      }
      if (ownerIdParam) {
        where.ownerId = ownerIdParam;
      }
      if (isAdmin && listingStatusFilter && ["PENDING","APPROVED","REJECTED"].includes(listingStatusFilter)) {
        where.listingStatus = listingStatusFilter;
      }
    }

    if (
      status &&
      ["DRAFT","PUBLISHED","ACTIVE","READY_TO_DRAW","FINISHED","CANCELLED","COMPLETED"].includes(status)
    ) {
      where.status = status;
    }

    if (search?.trim()) {
      const q = search.trim();
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    let orderBy = [{ createdAt: order }];
    if (sortBy === "participants" || sortBy === "participations") {
      orderBy = [{ participations: { _count: order } }, { createdAt: "desc" }];
    } else if (sortBy === "createdat") {
      orderBy = [{ createdAt: order }];
    }

    const [rows, total] = await Promise.all([
      prisma.raffle.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          title: true,
          description: true,
          imageUrl: true,
          youtubeUrl: true,
          freeShipping: true,
          prizeValue: true,
          prizeCategory: true,
          maxParticipants: true,
          startsAt: true,
          endsAt: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          isPrivate: true,
          listingStatus: true,
          // Moderación
          listingReviewedBy: true,
          listingReviewedAt: true,
          listingReason: true,
          listingLocked: true,
          // Reglas UX
          minTicketsPerParticipant: true,
          minTicketsIsMandatory: true,

          ownerId: true,
          owner: {
            select: { id: true, name: true, email: true, image: true, role: true },
          },
          winner: { select: PUBLIC_USER_SELECT },
          _count: { select: { tickets: true, participations: true } },
        },
      }),
      prisma.raffle.count({ where }),
    ]);

    // Traer info del moderador (si existe) para cada rifa
    const reviewerIds = Array.from(
      new Set(rows.map(r => r.listingReviewedBy).filter(Boolean))
    );

    let reviewersMap = {};
    if (reviewerIds.length > 0) {
      const reviewers = await prisma.user.findMany({
        where: { id: { in: reviewerIds } },
        select: { id: true, name: true, email: true, image: true },
      });
      reviewersMap = Object.fromEntries(reviewers.map(u => [u.id, u]));
    }

    const rafflesWithStats = rows.map((raffle) => ({
      ...raffle,
      winner: toPublicUser(raffle.winner),
      owner: raffle.owner && !(isAdmin || raffle.ownerId === userId) ? { ...raffle.owner, email: undefined } : raffle.owner,
      listingReviewedByUser: raffle.listingReviewedBy ? (reviewersMap[raffle.listingReviewedBy] || null) : null,
      unitPrice: TICKET_PRICE,
      stats: {
        totalTickets: raffle._count?.tickets ?? 0,
        totalParticipations: raffle._count?.participations ?? 0,
        ticketsSold: raffle._count?.tickets ?? 0,
        maxParticipantsReached: raffle.maxParticipants
          ? (raffle._count?.tickets ?? 0) >= raffle.maxParticipants
          : false,
        daysLeft: raffle.endsAt
          ? Math.max(
              0,
              Math.ceil((new Date(raffle.endsAt) - new Date()) / (1000 * 60 * 60 * 24))
            )
          : null,
        isExpired: raffle.endsAt ? new Date() > new Date(raffle.endsAt) : false,
      },
    }));

    return NextResponse.json({
      success: true,
      raffles: rafflesWithStats,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page < Math.ceil(total / limit),
        hasPrevPage: page > 1,
      },
      meta: { ticketPrice: TICKET_PRICE },
      filters: {
        status,
        ownerId: ownerIdParam,
        search,
        mine: mine ? "1" : undefined,
        asUser: isSuperAdmin ? (asUserParam || undefined) : undefined,
        includePrivate: isSuperAdmin ? (includePrivate ? "1" : "0") : undefined,
        listingStatus: listingStatusFilter || undefined,
      },
      code: "RAFFLES_FETCHED",
    });
  } catch (error) {
    console.error("Error fetching raffles:", error);
    return NextResponse.json(
      {
        error: "Error al obtener las rifas",
        code: "FETCH_ERROR",
        details:
          process.env.NODE_ENV === "development"
            ? String(error.message || error)
            : undefined,
      },
      { status: 500 }
    );
  }
}

/* =======================
   PUT y DELETE (incluye edición de metadatos nuevos)
   ======================= */

export async function PUT(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: "No autorizado", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true, role: true },
    });
    if (!dbUser) {
      return NextResponse.json(
        { error: "Usuario no encontrado en la base de datos", code: "USER_NOT_FOUND" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { id, action, ...updateData } = body;

    if (!id?.trim()) {
      return NextResponse.json(
        { error: "ID de rifa requerido", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    const existingRaffle = await prisma.raffle.findUnique({
      where: { id: id.trim() },
      include: { owner: true, _count: { select: { tickets: true, participations: true } } },
    });
    if (!existingRaffle) {
      return NextResponse.json(
        { error: "Rifa no encontrada", code: "RAFFLE_NOT_FOUND" },
        { status: 404 }
      );
    }

    const role = String(dbUser.role || "").toUpperCase();
    const isOwner = existingRaffle.ownerId === dbUser.id;
    const isAdmin = isAdminish(role);
    const isSuper = role === "SUPERADMIN";

    // ====== Moderación (validación de publicaciones) ======
    if (["approve_listing", "reject_listing", "request_listing", "approve_unlisted", "relist"].includes(action)) {
      if (action === "request_listing") {
        // Creador o admin puede volver a pedir aprobación (si el sorteo es público/listado)
        if (!isOwner && !isAdmin) {
          return NextResponse.json(
            { error: "No tienes permisos para solicitar publicación", code: "FORBIDDEN" },
            { status: 403 }
          );
        }
        if (isAdminUnlisted(existingRaffle) && !isAdmin) {
          return NextResponse.json({ error: LOCKED_MSG, code: "LISTING_LOCKED" }, { status: 403 });
        }
        if (existingRaffle.isPrivate) {
          return NextResponse.json(
            { error: "El sorteo está como 'no listado'. Debe ser público para solicitar aprobación.", code: "INVALID_STATE" },
            { status: 400 }
          );
        }
        const updated = await prisma.raffle.update({
          where: { id: id.trim() },
          data: { listingStatus: "PENDING" },
        });

        // notificar owner
        try {
          await prisma.notification.create({
            data: {
              userId: existingRaffle.ownerId,
              type: "SYSTEM_ALERT",
              title: "Publicación solicitada",
              message: `Tu rifa "${existingRaffle.title}" fue enviada a revisión para aparecer públicamente.`,
              raffleId: existingRaffle.id,
            },
          });
        } catch { /* no-op */ }

        return NextResponse.json({
          success: true,
          message: "Solicitud de publicación enviada",
          raffle: updated,
          code: "LISTING_PENDING",
        });
      }

      // approve/reject: solo ADMIN/SUPERADMIN
      if (!isAdmin) {
        return NextResponse.json(
          { error: "Solo un administrador puede moderar publicaciones", code: "FORBIDDEN" },
          { status: 403 }
        );
      }

      // Aprobar sin listar (o quitar del listado uno ya aprobado): se puede participar solo con el link
      if (action === "approve_unlisted") {
        const note = String(updateData?.reason || "").trim().slice(0, 450);
        const updated = await prisma.raffle.update({
          where: { id: id.trim() },
          data: {
            listingStatus: "APPROVED",
            isPrivate: true,
            listingReviewedBy: dbUser.id,
            listingReviewedAt: new Date(),
            listingReason: makeUnlistedReason(note),
            listingLocked: true,
          },
        });
        try {
          await prisma.notification.create({
            data: {
              userId: existingRaffle.ownerId,
              type: "SYSTEM_ALERT",
              title: "Sorteo aprobado (sin listar)",
              message: `"${existingRaffle.title}" fue aprobado, pero no va a aparecer en los listados de Riftea. Se puede participar con el link o el QR: compartilo vos.${note ? ` Motivo: ${note}` : ""}`,
              raffleId: existingRaffle.id,
            },
          });
        } catch {}
        try {
          await prisma.auditLog.create({
            data: {
              action: "raffle_approve_unlisted",
              userId: dbUser.id,
              targetType: "raffle",
              targetId: id.trim(),
              oldValues: { listingStatus: existingRaffle.listingStatus, isPrivate: existingRaffle.isPrivate },
              newValues: { listingStatus: "APPROVED", isPrivate: true, reason: note || null },
            },
          });
        } catch {}
        return NextResponse.json({ success: true, message: "Aprobado sin listar", raffle: updated, code: "LISTING_APPROVED_UNLISTED" });
      }

      // Volver a listar uno que un admin había dejado sin listar
      if (action === "relist") {
        const updated = await prisma.raffle.update({
          where: { id: id.trim() },
          data: {
            listingStatus: "APPROVED",
            isPrivate: false,
            listingReviewedBy: dbUser.id,
            listingReviewedAt: new Date(),
            listingReason: null,
            listingLocked: false,
          },
        });
        try {
          await prisma.notification.create({
            data: {
              userId: existingRaffle.ownerId,
              type: "SYSTEM_ALERT",
              title: "Sorteo listado",
              message: `"${existingRaffle.title}" ya aparece en los listados de Riftea.`,
              raffleId: existingRaffle.id,
            },
          });
        } catch {}
        try {
          await prisma.auditLog.create({
            data: {
              action: "raffle_relist",
              userId: dbUser.id,
              targetType: "raffle",
              targetId: id.trim(),
              oldValues: { isPrivate: existingRaffle.isPrivate, listingLocked: existingRaffle.listingLocked },
              newValues: { isPrivate: false, listingStatus: "APPROVED" },
            },
          });
        } catch {}
        await notifyFollowersNewRaffle(updated.id);
        return NextResponse.json({ success: true, message: "Sorteo listado", raffle: updated, code: "LISTING_RELISTED" });
      }

      if (action === "approve_listing") {
        const updated = await prisma.raffle.update({
          where: { id: id.trim() },
          data: {
            listingStatus: "APPROVED",
            listingReviewedBy: dbUser.id,
            listingReviewedAt: new Date(),
            listingReason: null,
            listingLocked: false,
          },
        });

        // Notificación al dueño
        try {
          await prisma.notification.create({
            data: {
              userId: existingRaffle.ownerId,
              type: "SYSTEM_ALERT",
              title: "Publicación aprobada",
              message: existingRaffle.isPrivate
                ? `Tu sorteo "${existingRaffle.title}" fue aprobado. Está como no listado: se participa con el link o el QR.`
                : `Tu sorteo "${existingRaffle.title}" fue aprobado y ahora aparece públicamente.`,
              raffleId: existingRaffle.id,
            },
          });
        } catch {}

        // Audit (best-effort)
        try {
          await prisma.auditLog.create({
            data: {
              action: `raffle_approve_listing`,
              userId: dbUser.id,
              targetType: "raffle",
              targetId: id.trim(),
              oldValues: { listingStatus: existingRaffle.listingStatus },
              newValues: { listingStatus: "APPROVED", listingReviewedBy: dbUser.id },
            },
          });
        } catch {}

        // Seguidores del organizador: aviso de sorteo nuevo (solo si queda listado)
        if (!updated.isPrivate) await notifyFollowersNewRaffle(updated.id);

        return NextResponse.json({
          success: true,
          message: "Rifa aprobada para listado público",
          raffle: updated,
          code: "LISTING_APPROVED",
        });
      }

      // === reject_listing ===
      // Acepta reasonCode (tipificado) y/o reason (texto libre)
      const { reasonCode, reason, note } = updateData || {};
      const codeStr = String(reasonCode || "").toUpperCase();
      const label = reasonLabel(codeStr);
      const noteStr = (typeof note === "string" ? note.trim() : "");
      const freeStr = (typeof reason === "string" ? reason.trim() : "");

      let finalReason = "";
      if (codeStr) {
        finalReason = `[${codeStr}] ${label}`;
        if (noteStr) finalReason += ` — ${noteStr}`;
      } else if (freeStr) {
        finalReason = freeStr;
      } else {
        // El creador tiene que saber qué corregir: sin motivo no se rechaza (igual que el contenido)
        return NextResponse.json(
          { error: "Escribí el motivo del rechazo.", code: "REASON_REQUIRED" },
          { status: 400 }
        );
      }
      if (finalReason.length > 500) finalReason = finalReason.slice(0, 500);

      const updated = await prisma.raffle.update({
        where: { id: id.trim() },
        data: {
          listingStatus: "REJECTED",
          listingReviewedBy: dbUser.id,
          listingReviewedAt: new Date(),
          listingReason: finalReason,
          listingLocked: false,
        },
      });

      // Notificación al dueño
      try {
        await prisma.notification.create({
          data: {
            userId: existingRaffle.ownerId,
            type: "SYSTEM_ALERT",
            title: "Publicación rechazada",
            message: `Tu rifa "${existingRaffle.title}" fue rechazada para listado público. Motivo: ${finalReason}`,
            raffleId: existingRaffle.id,
          },
        });
      } catch {}

      // Audit (best-effort)
      try {
        await prisma.auditLog.create({
          data: {
            action: `raffle_reject_listing`,
            userId: dbUser.id,
            targetType: "raffle",
            targetId: id.trim(),
            oldValues: { listingStatus: existingRaffle.listingStatus },
            newValues: { listingStatus: "REJECTED", listingReason: finalReason, listingReviewedBy: dbUser.id },
          },
        });
      } catch {}

      return NextResponse.json({
        success: true,
        message: "Rifa rechazada para listado público",
        raffle: updated,
        code: "LISTING_REJECTED",
      });
    }
    // ====== /Moderación ======

    // Resto de acciones (publicar/activar/finalizar/cancelar o edición)
    if (!isOwner && !isAdmin && !isSuper) {
      return NextResponse.json(
        { error: "No tienes permisos para modificar esta rifa", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    let updateObject = {};

    // Para validar requerimientos con regla (si se actualiza prize/max o min-tickets)
    const nextMinPP = Number.isFinite(Number(updateData.minTicketsPerParticipant)) && Number(updateData.minTicketsPerParticipant) > 0
      ? Math.floor(Number(updateData.minTicketsPerParticipant))
      : (existingRaffle.minTicketsPerParticipant || 1);

    const nextMandatory = updateData.minTicketsIsMandatory !== undefined
      ? Boolean(updateData.minTicketsIsMandatory)
      : Boolean(existingRaffle.minTicketsIsMandatory);

    const divisorFromRule = nextMandatory ? Math.max(1, nextMinPP) : 1;

    switch (action) {
      case "publish":
        if (existingRaffle.status !== "DRAFT") {
          return NextResponse.json(
            { error: "Solo se pueden publicar rifas en estado borrador", code: "INVALID_STATUS" },
            { status: 400 }
          );
        }
        updateObject = { status: "PUBLISHED", publishedAt: new Date() };
        break;

      case "activate":
        if (!["PUBLISHED", "DRAFT"].includes(existingRaffle.status)) {
          return NextResponse.json(
            { error: "Solo se pueden activar rifas publicadas o en borrador", code: "INVALID_STATUS" },
            { status: 400 }
          );
        }
        updateObject = {
          status: "ACTIVE",
          startsAt: updateData.startsAt ? new Date(updateData.startsAt) : new Date(),
          publishedAt: existingRaffle.publishedAt || new Date(),
        };
        break;

      case "finish":
        if (existingRaffle.status !== "ACTIVE" && existingRaffle.status !== "READY_TO_DRAW") {
          return NextResponse.json(
            { error: "Solo se pueden finalizar rifas activas o listas para sortear", code: "INVALID_STATUS" },
            { status: 400 }
          );
        }
        updateObject = { status: "FINISHED", drawnAt: new Date() };
        break;

      case "cancel":
        if (["FINISHED", "CANCELLED"].includes(existingRaffle.status)) {
          return NextResponse.json(
            { error: "No se puede cancelar una rifa ya finalizada o cancelada", code: "INVALID_STATUS" },
            { status: 400 }
          );
        }
        updateObject = { status: "CANCELLED" };
        break;

      default:
        // Edición de campos
        if (updateData.title !== undefined) {
          const t = String(updateData.title).trim();
          if (!t) {
            return NextResponse.json(
              { error: "El título no puede estar vacío", code: "VALIDATION_ERROR" },
              { status: 400 }
            );
          }
          updateObject.title = t;
        }

        if (updateData.description !== undefined) {
          const d = String(updateData.description).trim();
          if (!d) {
            return NextResponse.json(
              { error: "La descripción no puede estar vacía", code: "VALIDATION_ERROR" },
              { status: 400 }
            );
          }
          updateObject.description = d;
        }

        // Reglas UX: persistir si llegan
        if (updateData.minTicketsPerParticipant !== undefined) {
          const val = Number.isFinite(Number(updateData.minTicketsPerParticipant)) && Number(updateData.minTicketsPerParticipant) > 0
            ? Math.floor(Number(updateData.minTicketsPerParticipant))
            : 1;
          updateObject.minTicketsPerParticipant = val;
        }
        if (updateData.minTicketsIsMandatory !== undefined) {
          updateObject.minTicketsIsMandatory = Boolean(updateData.minTicketsIsMandatory);
        }

        // --- prizeValue ---
        const superRole = String(dbUser.role || "").toUpperCase() === "SUPERADMIN";
        if (updateData.prizeValue !== undefined) {
          const pv = normalizePrizeValue(updateData.prizeValue);
          if (!pv || pv < 1000) {
            return NextResponse.json(
              { error: "El valor del premio debe ser un entero ≥ 1000", code: "VALIDATION_ERROR" },
              { status: 400 }
            );
          }
          updateObject.prizeValue = pv;

          if (!superRole) {
            // mismo cálculo que en POST (aplica divisor por regla)
            const baseNeeded = Math.ceil(pv / potForRaffle(existingRaffle));
            const minRequired = Math.ceil(baseNeeded / divisorFromRule);

            const targetMax =
              updateData.maxParticipants !== undefined && updateData.maxParticipants !== null
                ? Math.trunc(Number(updateData.maxParticipants))
                : existingRaffle.maxParticipants;

            if (!Number.isFinite(targetMax) || targetMax < minRequired) {
              return NextResponse.json(
                { error: `maxParticipants debe ser ≥ ${minRequired} para cubrir el premio`, code: "VALIDATION_ERROR" },
                { status: 400 }
              );
            }
            if (updateData.maxParticipants === undefined) {
              updateObject.maxParticipants = targetMax;
            }
          } else {
            // SUPERADMIN: no forzamos minRequired
            if (updateData.maxParticipants !== undefined) {
              updateObject.maxParticipants = Math.trunc(Number(updateData.maxParticipants));
            }
          }
        }

        // --- maxParticipants solo ---
        if (updateData.maxParticipants !== undefined) {
          const mp =
            updateData.maxParticipants === null ? null : Math.trunc(Number(updateData.maxParticipants));
          if (mp === null || !Number.isFinite(mp) || mp <= 0) {
            return NextResponse.json(
              { error: "maxParticipants debe ser un entero mayor a 0", code: "VALIDATION_ERROR" },
              { status: 400 }
            );
          }

          if (!superRole) {
            const basePrize = updateObject.prizeValue ?? (existingRaffle.prizeValue ?? 0);
            const baseNeeded = Math.ceil(basePrize / potForRaffle(existingRaffle));
            const minRequired = Math.ceil(baseNeeded / divisorFromRule);

            if (mp < minRequired) {
              return NextResponse.json(
                { error: `maxParticipants debe ser ≥ ${minRequired}`, code: "VALIDATION_ERROR" },
                { status: 400 }
              );
            }
          }

          updateObject.maxParticipants = mp;
        }

        // Imagen: aceptar local/Blob/Supabase
        if (updateData.imageUrl !== undefined) {
          updateObject.imageUrl = normalizeImageUrl(updateData.imageUrl);
        }

        // Aceptar category o prizeCategory
        if (updateData.category !== undefined || updateData.prizeCategory !== undefined) {
          const cat = updateData.prizeCategory ?? updateData.category;
          updateObject.prizeCategory = cat ? String(cat).trim() : null;
        }

        // Cambiar “no listado / listado”
        if (updateData.isPrivate !== undefined) {
          if (typeof updateData.isPrivate !== "boolean") {
            return NextResponse.json(
              { error: "isPrivate debe ser boolean", code: "VALIDATION_ERROR" },
              { status: 400 }
            );
          }
          if (updateData.isPrivate === false && isAdminUnlisted(existingRaffle) && !isAdmin) {
            return NextResponse.json({ error: LOCKED_MSG, code: "LISTING_LOCKED" }, { status: 403 });
          }
          updateObject.isPrivate = updateData.isPrivate;

          // Si pasa a listado público (isPrivate=false) y no estaba aprobado, lo dejamos PENDING
          if (updateData.isPrivate === false && existingRaffle.listingStatus !== "APPROVED") {
            updateObject.listingStatus = "PENDING";
          }
        }

        // Fechas
        if (updateData.endsAt !== undefined || updateData.startsAt !== undefined) {
          const newStartsAt =
            updateData.startsAt !== undefined
              ? updateData.startsAt
              : existingRaffle.startsAt;
          const newEndsAt =
            updateData.endsAt !== undefined ? updateData.endsAt : existingRaffle.endsAt;
          const dateValidation = validateDates(newStartsAt, newEndsAt);
          if (!dateValidation.valid) {
            return NextResponse.json(
              { error: dateValidation.error, code: "VALIDATION_ERROR" },
              { status: 400 }
            );
          }
          if (updateData.endsAt !== undefined)
            updateObject.endsAt = dateValidation.endDate;
          if (updateData.startsAt !== undefined)
            updateObject.startsAt = dateValidation.startDate;
        }

        // 📺 YouTube
        if (updateData.youtubeUrl !== undefined) {
          const y = updateData.youtubeUrl ? String(updateData.youtubeUrl).trim() : null;
          if (y && !isValidYouTubeUrl(y)) {
            return NextResponse.json({ error: "El enlace de YouTube no es válido", code: "VALIDATION_ERROR" }, { status: 400 });
          }
          updateObject.youtubeUrl = y;
        }

        // 🚚 Envío
        if (updateData.freeShipping !== undefined) {
          updateObject.freeShipping = Boolean(updateData.freeShipping);
        }

        break;
    }

    if (Object.keys(updateObject).length === 0) {
      return NextResponse.json(
        { error: "Nada para actualizar", code: "NO_CHANGES" },
        { status: 400 }
      );
    }

    const updatedRaffle = await prisma.raffle.update({
      where: { id: id.trim() },
      data: updateObject,
      include: {
        owner: {
          select: { id: true, name: true, email: true, image: true, role: true },
        },
        winner: { select: { id: true, name: true, image: true } },
        _count: { select: { tickets: true, participations: true } },
      },
    });

    try {
      await prisma.auditLog.create({
        data: {
          action: action ? `raffle_${action}` : "update_raffle",
          userId: dbUser.id,
          targetType: "raffle",
          targetId: id.trim(),
          oldValues: {
            status: existingRaffle.status,
            title: existingRaffle.title,
            prizeValue: existingRaffle.prizeValue,
            maxParticipants: existingRaffle.maxParticipants,
            isPrivate: existingRaffle.isPrivate,
            prizeCategory: existingRaffle.prizeCategory || null,
            listingStatus: existingRaffle.listingStatus,
            freeShipping: existingRaffle.freeShipping,
            youtubeUrl: existingRaffle.youtubeUrl || null,
            minTicketsPerParticipant: existingRaffle.minTicketsPerParticipant ?? null,
            minTicketsIsMandatory: existingRaffle.minTicketsIsMandatory ?? false,
          },
          newValues: updateObject,
        },
      });
    } catch (e) {
      console.warn("auditLog update failed (ignored):", e?.message || e);
    }

    return NextResponse.json({
      success: true,
      message: `Rifa ${action ? action : "actualizada"} exitosamente`,
      raffle: updatedRaffle,
      code: action ? `RAFFLE_${action.toUpperCase()}` : "RAFFLE_UPDATED",
    });
  } catch (error) {
    console.error("Error updating raffle:", error);

    if (error?.code === "P2025") {
      return NextResponse.json(
        { error: "Rifa no encontrada", code: "RAFFLE_NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        error: "Error al actualizar la rifa",
        code: "UPDATE_ERROR",
        details:
          process.env.NODE_ENV === "development"
            ? String(error.message || error)
            : undefined,
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: "No autorizado", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true, role: true },
    });
    if (!dbUser) {
      return NextResponse.json(
        { error: "Usuario no encontrado en la base de datos", code: "USER_NOT_FOUND" },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id?.trim()) {
      return NextResponse.json(
        { error: "ID de rifa requerido", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    const existingRaffle = await prisma.raffle.findUnique({
      where: { id: id.trim() },
      select: {
        id: true,
        ownerId: true,
        title: true,
        status: true,
        prizeValue: true,
        maxParticipants: true,
        isPrivate: true,
        listingStatus: true,
        prizeCategory: true,
        freeShipping: true,
        youtubeUrl: true,
        minTicketsPerParticipant: true,
        minTicketsIsMandatory: true,
        _count: { select: { tickets: true, participations: true } },
      },
    });

    if (!existingRaffle) {
      return NextResponse.json(
        { error: "Rifa no encontrada", code: "RAFFLE_NOT_FOUND" },
        { status: 404 }
      );
    }

    const role = String(dbUser.role || "").toUpperCase();
    const isOwner = existingRaffle.ownerId === dbUser.id;
    const isSuperAdmin = role === "SUPERADMIN";
    const isAdmin = role === "ADMIN";

    if (!isOwner && !isAdmin && !isSuperAdmin) {
      return NextResponse.json(
        { error: "No tienes permisos para eliminar esta rifa", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    const hasTickets = (existingRaffle._count?.tickets ?? 0) > 0;
    const hasParts = (existingRaffle._count?.participations ?? 0) > 0;

    // Regla: si hay tickets/participaciones, solo SUPERADMIN puede eliminar
    if ((hasTickets || hasParts) && !isSuperAdmin) {
      return NextResponse.json(
        { error: "Solo un SUPERADMIN puede eliminar rifas con tickets o participaciones registradas", code: "HAS_REFS" },
        { status: 409 }
      );
    }

    await prisma.raffle.delete({ where: { id: id.trim() } });

    // Audit log (best-effort)
    try {
      await prisma.auditLog.create({
        data: {
          action: "delete_raffle",
          userId: dbUser.id,
          targetType: "raffle",
          targetId: id.trim(),
          oldValues: {
            title: existingRaffle.title,
            status: existingRaffle.status,
            prizeValue: existingRaffle.prizeValue,
            maxParticipants: existingRaffle.maxParticipants,
            isPrivate: existingRaffle.isPrivate,
            listingStatus: existingRaffle.listingStatus,
            prizeCategory: existingRaffle.prizeCategory || null,
            freeShipping: existingRaffle.freeShipping,
            youtubeUrl: existingRaffle.youtubeUrl || null,
            minTicketsPerParticipant: existingRaffle.minTicketsPerParticipant ?? null,
            minTicketsIsMandatory: existingRaffle.minTicketsIsMandatory ?? false,
            _count: existingRaffle._count,
          },
          newValues: { deleted: true, byRole: role },
        },
      });
    } catch (e) {
      console.warn("auditLog delete failed (ignored):", e?.message || e);
    }

    return NextResponse.json({
      success: true,
      message: "Rifa eliminada exitosamente",
      code: "RAFFLE_DELETED",
    });
  } catch (error) {
    console.error("Error deleting raffle:", error);

    if (error?.code === "P2025") {
      return NextResponse.json(
        { error: "Rifa no encontrada", code: "RAFFLE_NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        error: "Error al eliminar la rifa",
        code: "DELETE_ERROR",
        details:
          process.env.NODE_ENV === "development"
            ? String(error.message || error)
            : undefined,
      },
      { status: 500 }
    );
  }
}

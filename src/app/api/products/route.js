export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { titleCase } from '@/lib/title-case';
import { saveShots } from '@/lib/game-shots.server';
import { cleanShots } from '@/lib/game-shots';
import { isOwnPrivatePath, checkPrivateFile } from '@/lib/private-storage';
import { normalizeExternalUrl, EXTERNAL_HOSTS_TEXT } from '@/lib/external-link';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { productRuleError } from '@/lib/product-rules';
import { isValidType, isValidCategory, isCategoryForType, AGE_RANGES, sanitizePreviews, ADMIN_ONLY_TYPES, isGamePath } from '@/lib/product-catalog';

function toInt(v, def = 0) {
  const n = parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : def;
}

function sanitizeText(s, max = 2000) {
  return String(s ?? '').trim().slice(0, max);
}

// POST /api/products → crear producto digital
export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id || null;
    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    // Para vender contenido hace falta dónde cobrar (CBU/CVU o alias). Los admins no.
    const seller = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, payoutAccount: true } });
    const sellerRole = String(seller?.role || '').toUpperCase();
    if (!['ADMIN', 'SUPERADMIN'].includes(sellerRole) && !seller?.payoutAccount) {
      return NextResponse.json(
        { error: 'Antes de publicar contenido cargá tu CBU/CVU o alias en Mi Perfil → Datos de cobro.', code: 'PAYOUT_REQUIRED' },
        { status: 428 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const type = sanitizeText(body.type, 32);
    const title = titleCase(sanitizeText(body.title, 160));
    const description = sanitizeText(body.description, 4000);
    const priceCents = toInt(body.priceCents);
    const currency = sanitizeText(body.currency || 'ARS', 8) || 'ARS';
    let filePath = sanitizeText(body.filePath, 512) || null;
    // Entrega por link externo (Mega, MediaFire, Drive…): reemplaza al archivo subido
    const rawExternal = sanitizeText(body.externalUrl, 1000);
    const external = rawExternal ? normalizeExternalUrl(rawExternal) : null;
    if (rawExternal && !external) {
      return NextResponse.json({ error: `El link tiene que empezar con https:// y ser de ${EXTERNAL_HOSTS_TEXT}.` }, { status: 400 });
    }
    if (external) filePath = null;
    const bonusFilePath = sanitizeText(body.bonusFilePath, 512) || null;
    const isActive = Boolean(body.isActive ?? true);
    const isPrivate = Boolean(body.isPrivate);
    // Todo contenido nuevo pasa por la aprobación de un admin (salvo el superadmin)
    const isSuperCreator = String(session.user.role || '').toUpperCase() === 'SUPERADMIN';

    const coverUrl = sanitizeText(body.coverUrl, 512) || null;
    const category = sanitizeText(body.category, 32) || null;
    const ageRange = sanitizeText(body.ageRange, 8) || null;
    const prev = sanitizePreviews(body.previews);
    if (prev.error) return NextResponse.json({ error: prev.error }, { status: 400 });

    if (!type || !title || !Number.isFinite(priceCents) || priceCents < 0) {
      return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
    }
    if (!isValidType(type)) return NextResponse.json({ error: 'Elegí qué tipo de contenido es.' }, { status: 400 });
    {
      const role = String(session.user.role || '').toUpperCase();
      const t = String(type).toUpperCase();
      if (ADMIN_ONLY_TYPES.includes(t) && role !== 'ADMIN' && role !== 'SUPERADMIN') {
        return NextResponse.json({ error: 'Los juegos por ahora los publica solo el equipo de Riftea.' }, { status: 403 });
      }
      if (t === 'GAME' && !isGamePath(filePath)) {
        return NextResponse.json({ error: 'El juego tiene que ser un archivo .html.' }, { status: 400 });
      }
    }
    if (category && !isValidCategory(category)) return NextResponse.json({ error: 'Categoría inválida.' }, { status: 400 });
    if (['GAME', 'PHOTO'].includes(String(body.type || '').toUpperCase()) && !isCategoryForType(category, body.type))
      return NextResponse.json({ error: String(body.type).toUpperCase() === 'GAME' ? 'Elegí qué tipo de juego es.' : 'Elegí qué tipo de imágenes son.' }, { status: 400 });
    if (!ageRange) return NextResponse.json({ error: 'Elegí la clasificación por edad.' }, { status: 400 });
    if (!AGE_RANGES.includes(ageRange)) return NextResponse.json({ error: 'Edad inválida.' }, { status: 400 });
    if (!filePath && !external) return NextResponse.json({ error: 'Subí el archivo o pegá el link que va a recibir el comprador.' }, { status: 400 });
    if ((filePath && !isOwnPrivatePath(filePath, session.user.id)) || (bonusFilePath && !isOwnPrivatePath(bonusFilePath, session.user.id))) {
      return NextResponse.json({ error: 'Archivo inválido: volvé a subirlo.' }, { status: 400 });
    }
    for (const fp of [filePath, bonusFilePath].filter(Boolean)) {
      const fileError = await checkPrivateFile(fp);
      if (fileError) return NextResponse.json({ error: fileError }, { status: 400 });
    }
    if (coverUrl && !/^(\/uploads\/|https:\/\/)/.test(coverUrl)) {
      return NextResponse.json({ error: 'Tapa inválida.' }, { status: 400 });
    }
    const ruleError = productRuleError({ type, priceCents });
    if (ruleError) return NextResponse.json({ error: ruleError }, { status: 400 });

    const created = await prisma.product.create({
      data: {
        type: type.toUpperCase(),
        title,
        description: description || null,
        coverUrl,
        category,
        ageRange,
        ...(prev.value ? { previews: prev.value } : {}),
        priceCents,
        currency,
        filePath,
        bonusFilePath,
        externalUrl: external?.url || null,
        isActive,
        isPrivate,
        listingStatus: isSuperCreator ? 'APPROVED' : 'PENDING',
        sellerId: userId, // solo si existe en tu schema
      },
      select: { id: true, listingStatus: true },
    });

    // Capturas del juego (opcional)
    if (body.shots) {
      const sh = cleanShots(body.shots);
      if (!sh.error && sh.value.length) await saveShots(created.id, sh.value).catch(() => {});
    }

    // Avisos (best-effort): al vendedor y a los admins
    if (created.listingStatus === 'PENDING') {
      try {
        const admins = await prisma.user.findMany({ where: { role: { in: ['ADMIN', 'SUPERADMIN'] } }, select: { id: true } });
        await prisma.notification.createMany({
          data: [
            { userId, type: 'SYSTEM_ALERT', title: 'Contenido en revisión', message: `"${title}" quedó pendiente de aprobación. Te avisamos cuando se publique.`, actionUrl: '/ventas' },
            ...admins
              .filter((a) => a.id !== userId)
              .map((a) => ({ userId: a.id, type: 'SYSTEM_ALERT', title: 'Contenido para revisar', message: `Nuevo contenido pendiente: "${title}".`, actionUrl: '/admin/publicaciones-pendientes?kind=products' })),
          ],
        });
      } catch (e) {
        console.warn('notificación de producto pendiente (ignorada):', e?.message || e);
      }
    }

    return NextResponse.json({ ok: true, id: created.id, listingStatus: created.listingStatus });
  } catch (err) {
    console.error('POST /api/products error:', err);
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

// GET /api/products → listar productos del usuario
export async function GET(req) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id || null;
    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const where = { sellerId: userId };

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          type: true,
          title: true,
          priceCents: true,
          currency: true,
          isActive: true,
          createdAt: true,
          category: true,
          ageRange: true,
          coverUrl: true,
        },
      }),
      prisma.product.count({ where }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    return NextResponse.json({
      items,
      pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    });
  } catch (err) {
    console.error('GET /api/products error:', err);
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

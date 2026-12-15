// src/app/api/users/me/identity/route.js
// GET   → DNI, cuenta de cobro y WhatsApp del usuario logueado
// PATCH → { dni?, nickname?, payoutAccount?, payoutHolder? }
//         El DNI se carga una sola vez (para cambiarlo, soporte).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { normalizeDni, normalizePayoutAccount } from '@/lib/ar-ids';

const SELECT = {
  dni: true,
  payoutAccount: true,
  payoutAccountType: true,
  payoutHolder: true,
  whatsapp: true,
  name: true,
  lastNameChange: true,
  isVerified: true,
};

// Apodo público: 3 a 20 caracteres (letras, números, espacio, punto, guion bajo)
const NICK_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._]{1,18}[\p{L}\p{N}]$/u;

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: SELECT });
  return Response.json({
    ok: true,
    ...u,
    hasDni: !!u?.dni,
    hasPayout: !!u?.payoutAccount,
    hasNickname: !!u?.lastNameChange,
    suggestedNickname: (u?.name || '').trim().split(/\s+/)[0] || '',
  });
}

export async function PATCH(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  const userId = session.user.id;
  const body = await req.json().catch(() => ({}));
  const data = {};

  const current = await prisma.user.findUnique({ where: { id: userId }, select: SELECT });

  if (body.dni !== undefined) {
    const dni = normalizeDni(body.dni);
    if (!dni) return Response.json({ ok: false, error: 'El DNI debe tener 7 u 8 números.' }, { status: 400 });
    if (current?.dni && current.dni !== dni) {
      return Response.json(
        { ok: false, error: 'Tu DNI ya está cargado. Para cambiarlo escribinos desde Ayuda.' },
        { status: 409 }
      );
    }
    if (!current?.dni) data.dni = dni;
  }

  if (body.nickname !== undefined && !current?.lastNameChange) {
    const nick = String(body.nickname || '').trim().replace(/\s+/g, ' ');
    if (!NICK_RE.test(nick)) {
      return Response.json(
        { ok: false, error: 'El apodo tiene que tener entre 3 y 20 letras o números.' },
        { status: 400 }
      );
    }
    const taken = await prisma.user.findFirst({
      where: { id: { not: userId }, name: { equals: nick, mode: 'insensitive' }, lastNameChange: { not: null } },
      select: { id: true },
    });
    if (taken) return Response.json({ ok: false, error: 'Ese apodo ya lo usa otra persona. Probá con otro.' }, { status: 409 });
    data.name = nick;
    data.lastNameChange = new Date();
  }

  if (body.payoutAccount !== undefined) {
    const acc = normalizePayoutAccount(body.payoutAccount);
    if (!acc) {
      return Response.json(
        { ok: false, error: 'CBU/CVU inválido (22 números) o alias inválido (6 a 20 letras, números, punto o guion).' },
        { status: 400 }
      );
    }
    const holder = String(body.payoutHolder ?? '').trim();
    if (holder.length < 3 || holder.length > 80) {
      return Response.json({ ok: false, error: 'Escribí el nombre del titular de la cuenta.' }, { status: 400 });
    }
    data.payoutAccount = acc.account;
    data.payoutAccountType = acc.type;
    data.payoutHolder = holder;
    // Seguridad: al cargar o cambiar la cuenta, 72 h sin retiros (y aviso)
    if (current?.payoutAccount !== acc.account) {
      data.payoutUpdatedAt = new Date();
      // Cambiar la cuenta de cobro quita el ✓: hay que volver a revisarla
      if (current?.payoutAccount) data.isVerified = false;
      await prisma.notification
        .create({
          data: {
            userId,
            type: "SYSTEM_ALERT",
            subtype: "PAYOUT_CHANGED",
            title: current?.payoutAccount ? "🔒 Cambiaste tu cuenta de cobro" : "🔒 Cargaste tu cuenta de cobro",
            message: "Por seguridad, los retiros quedan pausados 72 h. Si no fuiste vos, escribinos desde Ayuda ya.",
            actionUrl: "/ayuda",
          },
        })
        .catch(() => {});
    }
  }

  if (Object.keys(data).length === 0) return Response.json({ ok: true, ...current });

  try {
    const u = await prisma.user.update({ where: { id: userId }, data, select: SELECT });
    return Response.json({ ok: true, ...u, hasDni: !!u.dni, hasPayout: !!u.payoutAccount, hasNickname: !!u.lastNameChange });
  } catch (e) {
    if (e?.code === 'P2002') {
      return Response.json(
        { ok: false, error: 'Ese DNI ya está registrado en otra cuenta. Si es tuyo, escribinos desde Ayuda.' },
        { status: 409 }
      );
    }
    console.error('PATCH /api/users/me/identity error:', e);
    return Response.json({ ok: false, error: 'No se pudieron guardar los datos.' }, { status: 500 });
  }
}

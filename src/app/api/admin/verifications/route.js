export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Verificación de organizadores y vendedores (solo SUPERADMIN).
// GET  ?filter=pendientes|verificados|todos → lista de quienes cobran plata (tienen sorteos o contenido)
// PUT  { userId, verified: boolean } → da o quita el ✓ (exige DNI y datos de cobro para darlo)
// PATCH { userId, dni?, payoutAccount?, payoutHolder?, verify? } → el superadmin carga o corrige los datos a mano
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { maskAccount, normalizeDni, normalizePayoutAccount } from "@/lib/ar-ids";
import { publicName } from "@/lib/public-user";

async function requireSuper() {
  const session = await getServerSession(authOptions);
  const role = String(session?.user?.role || "").toUpperCase();
  return session?.user?.id && role === "SUPERADMIN" ? session.user : null;
}

// Quienes cobran: organizan sorteos o venden contenido (sin contar tickets de sistema)
const SELLER_OR_ORGANIZER = {
  OR: [{ raffles: { some: {} } }, { products: { some: { type: { not: "TICKET" } } } }],
};

export async function GET(req) {
  const me = await requireSuper();
  if (!me) return NextResponse.json({ ok: false, error: "Solo el superadmin" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const f = sp.get("filter") || "pendientes";
  const q = String(sp.get("q") || "").trim();

  // Con búsqueda: cualquier usuario (para verificar a alguien antes de que publique)
  const where = {
    ...(q
      ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }
      : SELLER_OR_ORGANIZER),
    role: { not: "SUPERADMIN" },
    ...(f === "verificados" ? { isVerified: true } : f === "pendientes" ? { isVerified: false } : {}),
  };
  const users = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true, name: true, email: true, image: true, lastNameChange: true, isVerified: true, isActive: true,
      dni: true, payoutAccount: true, payoutAccountType: true, payoutHolder: true, createdAt: true,
      _count: { select: { raffles: true, products: { where: { type: { not: "TICKET" } } } } },
    },
  });

  const items = users.map((u) => ({
    id: u.id,
    publicName: publicName(u),
    accountName: u.name || "",
    email: u.email,
    image: u.image,
    isVerified: u.isVerified,
    isActive: u.isActive,
    memberSince: u.createdAt,
    raffles: u._count.raffles,
    products: u._count.products,
    dni: u.dni ? `•••${u.dni.slice(-3)}` : null,
    payout: u.payoutAccount ? `${u.payoutAccountType || ""} ${maskAccount(u.payoutAccount)}`.trim() : null,
    payoutHolder: u.payoutHolder || null,
    ready: !!u.dni && !!u.payoutAccount,
  }));
  const pending = await prisma.user.count({
    where: { ...SELLER_OR_ORGANIZER, role: { not: "SUPERADMIN" }, isVerified: false, dni: { not: null }, payoutAccount: { not: null } },
  });
  return NextResponse.json({ ok: true, items, pending });
}

export async function PUT(req) {
  const me = await requireSuper();
  if (!me) return NextResponse.json({ ok: false, error: "Solo el superadmin" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const userId = String(body.userId || "");
  const verified = body.verified === true;

  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, isVerified: true, dni: true, payoutAccount: true, role: true },
  });
  if (!u) return NextResponse.json({ ok: false, error: "Usuario no encontrado" }, { status: 404 });
  if (verified && (!u.dni || !u.payoutAccount)) {
    return NextResponse.json({ ok: false, error: "Le falta cargar el DNI o los datos de cobro." }, { status: 400 });
  }
  if (u.isVerified === verified) return NextResponse.json({ ok: true, isVerified: verified });

  await prisma.user.update({ where: { id: userId }, data: { isVerified: verified } });

  try {
    await prisma.notification.create({
      data: {
        userId,
        type: "SYSTEM_ALERT",
        title: verified ? "✓ Tu cuenta está verificada" : "Tu verificación fue retirada",
        message: verified
          ? "Ahora aparecés con el sello de verificado en tus sorteos y en tu tienda."
          : "Tu cuenta ya no figura como verificada. Si creés que es un error, escribinos desde Soporte.",
        actionUrl: verified ? `/tienda/${userId}` : "/soporte",
      },
    });
    await prisma.auditLog.create({
      data: {
        action: verified ? "user_verify" : "user_unverify",
        userId: me.id,
        targetType: "user",
        targetId: userId,
        oldValues: { isVerified: u.isVerified },
        newValues: { isVerified: verified },
      },
    });
  } catch {}

  return NextResponse.json({ ok: true, isVerified: verified });
}

export async function PATCH(req) {
  const me = await requireSuper();
  if (!me) return NextResponse.json({ ok: false, error: "Solo el superadmin" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const userId = String(body.userId || "");
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, dni: true, payoutAccount: true, payoutAccountType: true, payoutHolder: true, isVerified: true },
  });
  if (!u) return NextResponse.json({ ok: false, error: "Usuario no encontrado" }, { status: 404 });
  if (String(u.role).toUpperCase() === "SUPERADMIN") {
    return NextResponse.json({ ok: false, error: "Los datos de un superadmin no se editan desde acá" }, { status: 400 });
  }

  const data = {};
  const changed = [];
  if (String(body.dni ?? "").trim()) {
    const dni = normalizeDni(body.dni);
    if (!dni) return NextResponse.json({ ok: false, error: "El DNI debe tener 7 u 8 números." }, { status: 400 });
    if (dni !== u.dni) {
      const taken = await prisma.user.findFirst({ where: { dni, id: { not: userId } }, select: { id: true } });
      if (taken) return NextResponse.json({ ok: false, error: "Ese DNI ya lo tiene otra cuenta." }, { status: 409 });
      data.dni = dni;
      changed.push("dni");
    }
  }
  if (String(body.payoutAccount ?? "").trim()) {
    const acc = normalizePayoutAccount(body.payoutAccount);
    if (!acc) {
      return NextResponse.json(
        { ok: false, error: "CBU/CVU inválido (22 números) o alias inválido (6 a 20 letras, números, punto o guion)." },
        { status: 400 }
      );
    }
    if (acc.account !== u.payoutAccount) {
      data.payoutAccount = acc.account;
      data.payoutAccountType = acc.type;
      data.payoutUpdatedAt = new Date(); // misma seguridad que si la cambia el usuario: 72 h sin retiros
      changed.push("cuenta");
    }
  }
  if (body.payoutHolder !== undefined && String(body.payoutHolder).trim() !== (u.payoutHolder || "")) {
    const holder = String(body.payoutHolder || "").trim();
    if (holder.length < 3 || holder.length > 80) {
      return NextResponse.json({ ok: false, error: "Escribí el nombre del titular (3 a 80 letras)." }, { status: 400 });
    }
    data.payoutHolder = holder;
    changed.push("titular");
  }
  const finalDni = data.dni || u.dni;
  const finalAcc = data.payoutAccount || u.payoutAccount;
  const verify = body.verify === true;
  if (verify && (!finalDni || !finalAcc)) {
    return NextResponse.json({ ok: false, error: "Para verificar hacen falta el DNI y la cuenta de cobro." }, { status: 400 });
  }
  if (verify && !u.isVerified) data.isVerified = true;
  if (!Object.keys(data).length) return NextResponse.json({ ok: true, unchanged: true });

  try {
    await prisma.user.update({ where: { id: userId }, data });
  } catch (e) {
    if (e?.code === "P2002") return NextResponse.json({ ok: false, error: "Ese DNI ya lo tiene otra cuenta." }, { status: 409 });
    throw e;
  }

  try {
    if (changed.length) {
      await prisma.notification.create({
        data: {
          userId,
          type: "SYSTEM_ALERT",
          subtype: "PAYOUT_CHANGED",
          title: "🔒 Riftea actualizó tus datos",
          message:
            "Un administrador cargó o corrigió tu DNI o tus datos de cobro. Por seguridad, los retiros quedan pausados 72 h si cambió la cuenta. Si no lo pediste, escribinos a Soporte.",
          actionUrl: "/perfil",
        },
      });
    }
    if (data.isVerified) {
      await prisma.notification.create({
        data: {
          userId,
          type: "SYSTEM_ALERT",
          title: "✓ Tu cuenta está verificada",
          message: "Ahora aparecés con el sello de verificado en tus sorteos y en tu tienda.",
          actionUrl: `/tienda/${userId}`,
        },
      });
    }
    await prisma.auditLog.create({
      data: {
        action: "user_identity_admin_edit",
        userId: me.id,
        targetType: "user",
        targetId: userId,
        // Nunca los datos completos en el historial: solo qué cambió y versiones enmascaradas
        oldValues: { dni: u.dni ? `•••${u.dni.slice(-3)}` : null, cuenta: u.payoutAccount ? maskAccount(u.payoutAccount) : null, isVerified: u.isVerified },
        newValues: {
          cambios: changed,
          dni: finalDni ? `•••${finalDni.slice(-3)}` : null,
          cuenta: finalAcc ? maskAccount(finalAcc) : null,
          isVerified: data.isVerified ?? u.isVerified,
        },
      },
    });
  } catch {}

  return NextResponse.json({ ok: true, changed, isVerified: data.isVerified ?? u.isVerified });
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Verificación de organizadores y vendedores (solo SUPERADMIN).
// GET  ?filter=pendientes|verificados|todos → lista de quienes cobran plata (tienen sorteos o contenido)
// PUT  { userId, verified: boolean } → da o quita el ✓ (exige DNI y datos de cobro para darlo)
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { maskAccount } from "@/lib/ar-ids";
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
  const f = new URL(req.url).searchParams.get("filter") || "pendientes";

  const where = {
    ...SELLER_OR_ORGANIZER,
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

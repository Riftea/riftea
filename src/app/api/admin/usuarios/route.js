export const runtime = 'nodejs';
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { authorize, isSuperAdmin, ROLES, normalizeRole } from "@/lib/authz";

/* Utils */
const intOr = (v, fallback) => {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const parseSortBy = (v) =>
  (["name", "email", "role", "isActive", "createdAt"].includes(v) ? v : "name");
const parseSortDir = (v) => (v === "desc" ? "desc" : "asc");

/**
 * GET /api/admin/usuarios
 * Query:
 *  - lite=1                -> devuelve hasta 200 usuarios, campos mínimos (para autocompletar)
 *  - search: string
 *  - sortBy: "name" | "email" | "role" | "isActive" | "createdAt"
 *  - sortDir: "asc" | "desc"
 *  - page: 1-based
 *  - pageSize: 10 | 25 | 50 | 100 (capado a 100)
 *
 * Respuestas:
 *  - lite: { users: [...] }
 *  - full: { success: true, users: [...], total: number, page, pageSize }
 */
export async function GET(req) {
  try {
    const session = await getServerSession(authOptions);

    // Si querés que ADMIN también vea la lista, cambiá a [ROLES.SUPERADMIN, ROLES.ADMIN]
    const auth = authorize(session, [ROLES.SUPERADMIN]);
    if (!auth.ok) {
      const status = auth.reason === "NO_SESSION" ? 401 : 403;
      return NextResponse.json(
        {
          success: false,
          error:
            auth.reason === "NO_SESSION"
              ? "No has iniciado sesión"
              : "No tienes permisos para acceder a esta función",
        },
        { status }
      );
    }

    const { searchParams } = new URL(req.url);
    const lite = searchParams.get("lite") === "1";

    // --- MODO LITE (autocompletar): rápido y sin paginar
    if (lite) {
      const search = (searchParams.get("search") || "").trim();
      const whereLite = search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          }
        : {};

      const users = await prisma.user.findMany({
        where: whereLite,
        orderBy: { createdAt: "desc" },
        take: 200,
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      });

      // Respuesta sencilla (lo que consumen tus pantallas de emitir tickets)
      return NextResponse.json({ users });
    }

    // --- MODO COMPLETO: con paginación/orden
    const search = (searchParams.get("search") || "").trim();
    const sortBy = parseSortBy(searchParams.get("sortBy") || "name");
    const sortDir = parseSortDir(searchParams.get("sortDir") || "asc");
    const page = intOr(searchParams.get("page"), 1);
    const rawPageSize = intOr(searchParams.get("pageSize"), 10);
    const pageSize = clamp(rawPageSize, 1, 100);

    const where =
      search.length > 0
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
              { role: { contains: search, mode: "insensitive" } },
            ],
          }
        : {};

    const orderBy =
      sortBy === "isActive"
        ? { isActive: sortDir }
        : sortBy === "email"
        ? { email: sortDir }
        : sortBy === "role"
        ? { role: sortDir }
        : sortBy === "createdAt"
        ? { createdAt: sortDir }
        : { name: sortDir };

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          isVerified: true,
          storePrivate: true,
          dni: true,
          payoutAccount: true,
          createdAt: true,
        },
      }),
    ]);

    // DNI y cuenta de cobro nunca salen: solo si están cargados
    const safe = users.map(({ dni, payoutAccount, ...u }) => ({ ...u, hasDni: !!dni, hasPayout: !!payoutAccount }));
    return NextResponse.json({ success: true, users: safe, total, page, pageSize });
  } catch (error) {
    console.error("[ADMIN/USUARIOS] GET error:", error);
    return NextResponse.json(
      { success: false, error: "Error interno del servidor" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/usuarios
 * Body: { userId: string, role?: "USER" | "ADMIN", isActive?: boolean, isVerified?: boolean }
 * Reglas:
 *  - Solo SUPERADMIN
 *  - No tocar a otro SUPERADMIN (si no es uno mismo)
 *  - No degradar al último SUPERADMIN
 *  - No puedes suspender tu propia cuenta (isActive=false)
 */
export async function PATCH(req) {
  try {
    const session = await getServerSession(authOptions);

    if (!isSuperAdmin(session)) {
      const status = !session?.user ? 401 : 403;
      return NextResponse.json(
        {
          success: false,
          error: !session?.user
            ? "No has iniciado sesión"
            : "Solo el SUPERADMIN puede modificar usuarios",
        },
        { status }
      );
    }

    const body = await req.json();
    const { userId } = body || {};
    if (!userId || typeof userId !== "string") {
      return NextResponse.json(
        { success: false, error: "ID de usuario inválido" },
        { status: 400 }
      );
    }

    const role = body?.role ? normalizeRole(body.role) : undefined;
    const wantsRoleChange = typeof role === "string";
    const wantsActiveChange = typeof body?.isActive === "boolean";
    const wantsVerifiedChange = typeof body?.isVerified === "boolean";

    if (!wantsRoleChange && !wantsActiveChange && !wantsVerifiedChange) {
      return NextResponse.json(
        { success: false, error: "Nada para actualizar" },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        isVerified: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { success: false, error: "Usuario no encontrado" },
        { status: 404 }
      );
    }

    const updates = {};

    // ===== Manejo de ROLE (opcional)
    if (wantsRoleChange) {
      // Solo permitir USER o ADMIN (no se asigna SUPERADMIN desde este endpoint)
      if (![ROLES.USER, ROLES.ADMIN].includes(role)) {
        return NextResponse.json(
          {
            success: false,
            error: `Rol inválido. Solo se permite: ${ROLES.USER}, ${ROLES.ADMIN}`,
          },
          { status: 400 }
        );
      }

      // Evitar auto-degradación de SUPERADMIN
      if (targetUser.id === session.user.id && role !== ROLES.SUPERADMIN) {
        return NextResponse.json(
          { success: false, error: "No puedes cambiar tu propio rol de SUPERADMIN" },
          { status: 400 }
        );
      }

      // No tocar a otro SUPERADMIN (si no es uno mismo)
      if (
        normalizeRole(targetUser.role) === ROLES.SUPERADMIN &&
        targetUser.id !== session.user.id
      ) {
        return NextResponse.json(
          { success: false, error: "No puedes cambiar el rol de otro SUPERADMIN" },
          { status: 403 }
        );
      }

      // No dejar al sistema sin SUPERADMIN
      if (
        normalizeRole(targetUser.role) === ROLES.SUPERADMIN &&
        role !== ROLES.SUPERADMIN
      ) {
        const superadmins = await prisma.user.count({
          where: { role: ROLES.SUPERADMIN },
        });
        if (superadmins <= 1) {
          return NextResponse.json(
            {
              success: false,
              error:
                "No puedes degradar al último SUPERADMIN. Crea otro SUPERADMIN y luego intenta de nuevo.",
            },
            { status: 400 }
          );
        }
      }

      updates.role = role;
    }

    // ===== Manejo de isActive (opcional)
    if (wantsActiveChange) {
      // Evitar suspender tu propia cuenta
      if (targetUser.id === session.user.id && body.isActive === false) {
        return NextResponse.json(
          { success: false, error: "No puedes suspender tu propia cuenta" },
          { status: 400 }
        );
      }
      updates.isActive = body.isActive;
    }

    // ===== Manejo de isVerified (opcional): para dar el ✓ tiene que tener DNI y cuenta de cobro
    if (wantsVerifiedChange) {
      if (body.isVerified) {
        const ids = await prisma.user.findUnique({ where: { id: userId }, select: { dni: true, payoutAccount: true } });
        if (!ids?.dni || !ids?.payoutAccount) {
          return NextResponse.json(
            { success: false, error: "Le falta cargar el DNI o los datos de cobro." },
            { status: 400 }
          );
        }
      }
      updates.isVerified = body.isVerified;
    }

    await prisma.user.update({
      where: { id: userId },
      data: updates,
    });

    return NextResponse.json({
      success: true,
      message: "Usuario actualizado",
      updated: updates,
    });
  } catch (error) {
    console.error("[ADMIN/USUARIOS] PATCH error:", error);
    if (error?.code === "P2025") {
      return NextResponse.json(
        { success: false, error: "Usuario no encontrado" },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { success: false, error: "Error interno del servidor" },
      { status: 500 }
    );
  }
}


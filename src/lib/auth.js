// src/lib/auth.js
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { checkCode, normEmail, validEmail } from "@/lib/login-code.server";
import { getServerSession } from "next-auth/next";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

/* ================= ENV VARS robustas ================= */
const NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || "";

// Soportar ambos nombres posibles (GOOGLE_CLIENT_ID / GOOGLE_ID)
const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID ||
  process.env.GOOGLE_ID ||
  "";

// Soportar ambos nombres posibles (GOOGLE_CLIENT_SECRET / GOOGLE_SECRET)
const GOOGLE_CLIENT_SECRET =
  process.env.GOOGLE_CLIENT_SECRET ||
  process.env.GOOGLE_SECRET ||
  "";

// Aviso útil si faltan envs críticas (solo en dev)
if (process.env.NODE_ENV !== "production") {
  const missing = [];
  if (!NEXTAUTH_SECRET) missing.push("NEXTAUTH_SECRET");
  if (!GOOGLE_CLIENT_ID) missing.push("GOOGLE_CLIENT_ID (o GOOGLE_ID)");
  if (!GOOGLE_CLIENT_SECRET) missing.push("GOOGLE_CLIENT_SECRET (o GOOGLE_SECRET)");
  if (missing.length) {
    console.warn("[AUTH] Faltan variables .env:", missing.join(", "));
  }
}

/* ================= NextAuth options ================= */
export const authOptions = {
  trustHost: true,
  secret: NEXTAUTH_SECRET,

  providers: [
    GoogleProvider({
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
    }),
    // Ingreso con el código que llega por mail (si Google falla o la persona no tiene Google).
    // Con el mismo mail entra a la misma cuenta que con Google.
    CredentialsProvider({
      id: "email-code",
      name: "Código por mail",
      credentials: { email: { type: "email" }, code: { type: "text" } },
      async authorize(creds) {
        const email = normEmail(creds?.email);
        if (!validEmail(email)) return null;
        if (!(await checkCode(email, creds?.code))) return null;
        let u = await prisma.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, image: true, role: true } });
        if (!u) {
          u = await prisma.user.create({
            data: { email, name: email.split("@")[0].slice(0, 40), password: "EMAIL_CODE_USER", firstLogin: true },
            select: { id: true, name: true, email: true, image: true, role: true },
          });
        }
        return { id: u.id, email: u.email, name: u.name, image: u.image, role: u.role };
      },
    }),
  ],

  // ⚠️ Hotfix: JAMÁS bloquear el login por fallas de DB
  callbacks: {
    async signIn({ user, account }) {
      if (!user?.email) {
        console.warn("[SIGNIN] sin email -> permitir igual para no romper flujo");
        return true; // nunca cortar
      }
      console.log("[SIGNIN] intento:", user.email, "provider:", account?.provider);
      return true; // ✅ permitimos siempre; la persistencia va en events.signIn
    },

    /**
     * JWT: almacena datos mínimos, rehidrata desde DB y soporta session.update({...})
     */
    async jwt({ token, user, trigger, session }) {
      // 1) Primer login o cuando NextAuth inyecta "user" desde el provider:
      if (user) {
        if (!token.id && user.id) token.id = user.id; // id si viene del adapter
        if (user.name != null) token.name = user.name;
        if (user.email != null) token.email = user.email;
        if (user.image != null) token.image = user.image;
        if (user.whatsapp != null) token.whatsapp = user.whatsapp;
        if (user.role != null) token.role = String(user.role); // mantener MAYÚSCULAS (USER/ADMIN/SUPERADMIN)
      }

      // 2) Soportar session.update({ ... }) desde el cliente
      if (trigger === "update" && session) {
        if (session.name != null) token.name = session.name;
        if (session.whatsapp != null) token.whatsapp = session.whatsapp;
        if (session.image != null) token.image = session.image;
        if (session.role != null) token.role = String(session.role); // sin .toLowerCase()
      }

      // Propagar id si faltaba (común cuando no hay adapter)
      if (!token.id && token.sub) token.id = token.sub;

      // 3) REHIDRATAR DESDE DB: la DB manda (evita que el provider pise tu nombre)
      const uid = token?.id || token?.sub;
      const emailForLookup = token?.email; // fallback si no hay id
      if (uid || emailForLookup) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: uid ? { id: uid } : { email: emailForLookup },
            select: {
              id: true,
              email: true,
              name: true,
              image: true,
              whatsapp: true,
              role: true,
            },
          });
          if (dbUser) {
            token.id = dbUser.id;
            token.sub = dbUser.id;
            token.email = dbUser.email ?? token.email;
            token.name = dbUser.name ?? token.name;
            token.image = dbUser.image ?? token.image;
            token.whatsapp = dbUser.whatsapp ?? token.whatsapp;
            token.role = String(dbUser.role); // MAYÚSCULAS
          }
        } catch (e) {
          // no rompemos el flujo si falla DB
          console.warn("[JWT] fallo rehidratando desde DB (ignorado):", e?.message);
        }
      }

      return token;
    },

    /**
     * SESSION: prioriza token (rápido) y minimiza acceso a DB.
     * Si hay que enriquecer, usa UNA consulta liviana con _count (no incluye listas).
     */
    async session({ session, token }) {
      // Asegurar objeto user
      session.user ??= {};

      // 1) Copiar desde el token (estado global rápido)
      if (token?.id) {
        session.user.id = token.id;
        session.user.dbId = token.id;
      }
      if (token?.email) session.user.email = token.email;
      if (token?.name != null) session.user.name = token.name;
      if (token?.image != null) session.user.image = token.image;
      if (token?.whatsapp != null) session.user.whatsapp = token.whatsapp;
      if (token?.role != null) session.user.role = String(token.role); // mantener MAYÚSCULAS

      // 2) Intentar enriquecer con una sola query liviana (si hay email)
      if (!session?.user?.email) return session;

      try {
        // Consulta liviana: NO traemos listas; usamos _count
        const dbUser = await prisma.user.findUnique({
          where: { email: session.user.email },
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            whatsapp: true,
            role: true,
            isActive: true,
            createdAt: true,
            // Contadores sin traer arrays completos
            _count: {
              select: {
                tickets: {
                  where: { isUsed: false },
                },
                purchases: true,
                wonRaffles: true,
                notifications: {
                  where: { read: false },
                },
              },
            },
          },
        });

        if (dbUser) {
          // Campos base (DB gana)
          session.user.id = dbUser.id;
          session.user.dbId = dbUser.id;
          session.user.name = dbUser.name ?? session.user.name ?? null;
          session.user.image = dbUser.image ?? session.user.image ?? null;
          session.user.whatsapp = dbUser.whatsapp ?? session.user.whatsapp ?? null;
          session.user.role = String(dbUser.role ?? session.user.role ?? "USER"); // MAYÚSCULAS
          session.user.isActive = dbUser.isActive;
          session.user.memberSince = dbUser.createdAt;

          // Contadores
          session.user.availableTickets = dbUser._count?.tickets ?? 0;
          session.user.totalPurchases = dbUser._count?.purchases ?? 0;
          session.user.wonRaffles = dbUser._count?.wonRaffles ?? 0;
          session.user.unreadNotifications = dbUser._count?.notifications ?? 0;

          console.log("[SESSION] OK:", dbUser.email, "role:", session.user.role);
        } else {
          // Usuario no existe aún en DB
          session.user.role = "USER";
          session.user.availableTickets = 0;
          session.user.totalPurchases = 0;
          session.user.wonRaffles = 0;
          session.user.unreadNotifications = 0;
          console.log("[SESSION] user no existe en DB aún:", session.user.email);
        }
      } catch (err) {
        // Si falla la DB, no rompemos la sesión
        session.user.role = session.user.role ?? "USER";
        session.user.availableTickets = session.user.availableTickets ?? 0;
        session.user.totalPurchases = session.user.totalPurchases ?? 0;
        session.user.wonRaffles = session.user.wonRaffles ?? 0;
        session.user.unreadNotifications = session.user.unreadNotifications ?? 0;
        console.error("[SESSION] error DB (ignorado):", err?.message);
      }

      return session;
    },
  },

  // Persistencia de usuario en DB ➜ best-effort y NO bloqueante
  events: {
    async signIn({ user }) {
      if (!user?.email) return;

      try {
        // ✅ Verificar existencia con una sola consulta
        const existingUser = await prisma.user.findUnique({
          where: { email: user.email },
          select: { id: true, name: true, firstLogin: true, image: true },
        });

        const isNewUser = !existingUser;
        // El ingreso con código por mail crea la cuenta antes (con firstLogin): también es bienvenida
        const welcome = isNewUser || existingUser?.firstLogin === true;
        let userId;
        let finalName;

        if (isNewUser) {
          // Usuario NUEVO - Crear en DB (tomamos nombre del provider SOLO en alta)
          const newUser = await prisma.user.create({
            data: {
              name: user.name ?? null,
              email: user.email,
              image: user.image ?? null,
              password: "NEXTAUTH_USER",
              firstLogin: true,
            },
            select: { id: true, name: true },
          });

          userId = newUser.id;
          finalName = newUser.name;
          console.log("[EVENT signIn] NUEVO usuario creado:", user.email);
        } else {
          // Usuario EXISTENTE - NO sobreescribir name (respetamos el que puso en tu plataforma)
          // Solo actualizamos image si viene algo nuevo; si el nombre en DB está vacío, lo completamos con el de Google.
          const shouldSetName = !existingUser.name && user.name; // solo si estaba vacío
          const updatedUser = await prisma.user.update({
            where: { email: user.email },
            data: {
              name: shouldSetName ? user.name : undefined,
              // La foto de Google solo reemplaza a otra de Google (o a ninguna): no pisa la que el usuario subió.
              image:
                user.image && (!existingUser.image || /googleusercontent\.com/.test(existingUser.image))
                  ? user.image
                  : undefined,
            },
            select: { id: true, name: true },
          });

          userId = updatedUser.id;
          finalName = updatedUser.name;
          console.log("[EVENT signIn] Usuario existente actualizado (sin pisar name):", user.email);
        }

        // ⭐ Notificación de bienvenida / regreso (no bloqueante)
        try {
          const notificationTitle = welcome
            ? "¡Bienvenido a Riftea!"
            : "¡Hola de nuevo!";
          const notificationMessage = welcome
            ? `¡Hola ${finalName ?? ""}! Gracias por registrarte. ¡Esperamos que disfrutes de los sorteos!`
            : `¡Bienvenido de vuelta, ${finalName ?? ""}! ¡Que tengas suerte en los sorteos!`;

          await prisma.notification.create({
            data: {
              userId,
              title: notificationTitle,
              message: notificationMessage,
              type: "SYSTEM_ALERT",
              subtype: welcome ? "WELCOME" : "LOGIN",
              // El "hola de nuevo" no suma al contador de la campana
              ...(welcome ? {} : { read: true, readAt: new Date() }),
            },
          });

          if (welcome) {
            // marcar primer login como completado
            await prisma.user.update({
              where: { id: userId },
              data: { firstLogin: false },
            });
          }
        } catch (notificationError) {
          console.error("[NOTIFICATION] Error creando notificación (ignorado):", notificationError?.message);
        }
      } catch (mainError) {
        console.error("[EVENT signIn] Error principal (ignorado):", mainError?.message);
        // No bloquear el login por errores de DB
      }
    },

    async signOut() {
      console.log("[EVENT] signOut");
    },
  },

  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },

  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
  },
};

/* ================= Helpers ================= */
export async function getServerAuth() {
  try {
    return await getServerSession(authOptions);
  } catch (error) {
    console.error("[AUTH] Error getting server session:", error);
    return null;
  }
}

export async function requireAdmin() {
  const session = await getServerAuth();
  if (!session?.user) throw new Error("Authentication required");
  // Comparación en minúsculas para compatibilidad (aunque guardamos MAYÚSCULAS en session)
  if (!["admin", "superadmin"].includes(String(session.user.role).toLowerCase())) {
    throw new Error("Admin access required");
  }
  return session;
}

export async function getCurrentUser() {
  try {
    const session = await getServerSession(authOptions);
    return session?.user || null;
  } catch (error) {
    console.error("[AUTH] Error getting current user:", error);
    return null;
  }
}

export async function requireAuth() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Authentication required");
  return user;
}

export function createErrorResponse(message, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status });
}
export function createSuccessResponse(data, message = "Success") {
  return NextResponse.json({ success: true, message, data });
}
export function createUnauthorizedResponse(message = "Unauthorized") {
  return NextResponse.json({ success: false, error: message }, { status: 401 });
}
export const verifyAuth = getCurrentUser;

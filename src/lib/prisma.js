// src/lib/prisma.js
import { PrismaClient } from '@prisma/client';
import { assertLocalServices } from './env-guard.js';

const globalForPrisma = globalThis;
const isProd = process.env.NODE_ENV === 'production';

// ⚠️ Importante: el URL real viene del .env (DATABASE_URL con pgBouncer)
// No pases DIRECT_URL aquí: DIRECT_URL es solo para migraciones.

function createBaseClient() {
  // Fuera de Vercel, bloquea conexiones a bases remotas (ver env-guard.js)
  assertLocalServices('prisma');
  return new PrismaClient({
    // Aseguramos el datasource explícitamente (evita sorpresas si el env cambia)
    datasources: { db: { url: process.env.DATABASE_URL } },
    // Logs: verbosos en dev, mínimos en prod
    log: isProd ? ['error'] : ['error', 'warn'],
  });
}

// 📲 Cada notificación que se guarda también sale como aviso al celu (si el usuario lo activó).
// Se manda después de responder (after), así no demora ni traba transacciones.
function withPush(base) {
  const toItems = (data) =>
    (Array.isArray(data) ? data : [data])
      .filter(Boolean)
      .map((d) => ({ userId: d.userId || d.user?.connect?.id, title: d.title, body: d.message, url: d.actionUrl }));

  const schedule = (items) => {
    if (!items.length || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return;
    const run = () => import('./push.js').then((m) => m.sendPush(base, items)).catch((e) => console.warn('[push]', e?.message));
    import('next/server')
      .then(({ after }) => {
        try {
          after(run);
        } catch {
          run(); // fuera de un pedido (scripts): se manda directo
        }
      })
      .catch(run);
  };

  return base.$extends({
    query: {
      notification: {
        async create({ args, query }) {
          const r = await query(args);
          schedule(toItems(args.data));
          return r;
        },
        async createMany({ args, query }) {
          const r = await query(args);
          schedule(toItems(args.data));
          return r;
        },
      },
    },
  });
}

function createPrismaClient() {
  return withPush(createBaseClient());
}

// Singleton en dev para evitar "Too many Prisma Clients"
// En prod (serverless) una nueva instancia por lambda está OK.
export const prisma = globalForPrisma.prisma ?? createPrismaClient();
if (!isProd) globalForPrisma.prisma = prisma;

export default prisma;

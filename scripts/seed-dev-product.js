// scripts/seed-dev-product.js
// Crea el fondo de prueba en versiones x1, x2, x5 y x10 en la base LOCAL para probar el circuito de compra.
// Uso: node scripts/seed-dev-product.js
// Es idempotente: si el producto ya existe, no lo duplica.
require('dotenv').config({ path: '.env.local' });
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

// Solo base local (misma guarda que db-smoke.js)
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]', 'db', 'host.docker.internal'];
let dbHost = '(URL inválida)';
try { dbHost = new URL(process.env.DATABASE_URL).hostname; } catch {}
if (!LOCAL_HOSTS.includes(dbHost)) {
  console.error(`BLOQUEADO: DATABASE_URL no es local (${dbHost}). Este script es solo para desarrollo.`);
  process.exit(1);
}

const PRICE_PESOS = Number(process.env.RAFFLES_TICKET_PRICE || 10000);
const BASE = 'Fondo de pantalla Argentina';
// x1, x2, x5, x10: cada versión regala esa cantidad de tickets.
const VARIANTS = [1, 2, 5, 10].map((m) => ({
  title: m === 1 ? `${BASE} (prueba)` : `${BASE} x${m} (prueba)`,
  mult: m,
}));

(async () => {
  const p = new PrismaClient();
  try {
    const seller = await p.user.findFirst({
      where: { role: 'SUPERADMIN' },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!seller) {
      console.error('No hay ningún usuario SUPERADMIN en la base local. Iniciá sesión primero.');
      process.exitCode = 1;
      return;
    }

    for (const v of VARIANTS) {
      const priceCents = PRICE_PESOS * 100 * v.mult;
      const description =
        v.mult === 1
          ? 'Fondo para celular 1080x2400. Producto de prueba: regala 1 ticket.'
          : `Pack de apoyo x${v.mult}: el mismo fondo 1080x2400 y ${v.mult} tickets de regalo. Producto de prueba.`;
      const existing = await p.product.findFirst({ where: { title: v.title } });
      if (existing) {
        await p.product.update({
          where: { id: existing.id },
          data: { priceCents, isActive: true, type: 'PHOTO', description },
        });
        console.log(`Ya existía, actualizado: "${v.title}" a $${priceCents / 100}`);
      } else {
        await p.product.create({
          data: { type: 'PHOTO', title: v.title, description, priceCents, currency: 'ARS', isActive: true, sellerId: seller.id },
        });
        console.log(`Creado: "${v.title}" a $${priceCents / 100} (${v.mult} ticket${v.mult > 1 ? 's' : ''})`);
      }
    }

    const hidden = await p.product.count({
      where: { OR: [{ type: 'TICKET' }, { priceCents: { lt: PRICE_PESOS * 100 } }] },
    });
    console.log(`Productos viejos ocultos por las reglas nuevas (tickets o menos de $${PRICE_PESOS}): ${hidden}`);
  } catch (e) {
    console.error('ERROR:', e.code || '', e.message);
    process.exitCode = 1;
  } finally {
    await p.$disconnect();
  }
})();

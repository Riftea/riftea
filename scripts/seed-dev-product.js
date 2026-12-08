// scripts/seed-dev-product.js
// Crea UN producto de prueba en la base LOCAL para probar el circuito de compra.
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

const TITLE = 'Fondo de pantalla Argentina (prueba)';
const PRICE_PESOS = Number(process.env.RAFFLES_TICKET_PRICE || 10000);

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

    const existing = await p.product.findFirst({ where: { title: TITLE } });
    if (existing) {
      const updated = await p.product.update({
        where: { id: existing.id },
        data: { priceCents: PRICE_PESOS * 100, isActive: true, type: 'PHOTO' },
      });
      console.log(`Ya existía; precio ajustado a $${PRICE_PESOS} y activo. id=${updated.id}`);
      return;
    }

    const created = await p.product.create({
      data: {
        type: 'PHOTO',
        title: TITLE,
        description: 'Fondo para celular 1080x2400. Producto de prueba: cada compra regala 1 ticket.',
        priceCents: PRICE_PESOS * 100,
        currency: 'ARS',
        isActive: true,
        sellerId: seller.id,
      },
    });
    console.log(`Producto creado: "${TITLE}" a $${PRICE_PESOS}. id=${created.id}`);

    const hidden = await p.product.count({
      where: { OR: [{ type: 'TICKET' }, { priceCents: { lt: PRICE_PESOS * 100 } }] },
    });
    console.log(`Productos ocultos por las reglas nuevas (tickets o menos de $${PRICE_PESOS}): ${hidden}`);
  } catch (e) {
    console.error('ERROR:', e.code || '', e.message);
    process.exitCode = 1;
  } finally {
    await p.$disconnect();
  }
})();

// scripts/db-smoke.js
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

// Guarda de aislamiento: fuera de Vercel solo se permite una base local.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]', 'db', 'host.docker.internal'];
let dbHost = '(URL inválida)';
try { dbHost = new URL(process.env.DATABASE_URL).hostname; } catch {}
if (process.env.VERCEL !== '1' && process.env.ALLOW_REMOTE_SERVICES !== '1' && !LOCAL_HOSTS.includes(dbHost)) {
  console.error(`DB BLOQUEADA: DATABASE_URL apunta a un host no local (${dbHost}). Definí ALLOW_REMOTE_SERVICES=1 si es intencional.`);
  process.exit(1);
}

(async () => {
  const p = new PrismaClient();
  try {
    await p.$queryRawUnsafe('SELECT 1');
    console.log('DB OK');
  } catch (e) {
    console.error('DB ERROR:', e.code, e.message);
    process.exitCode = 1;
  } finally {
    await p.$disconnect();
  }
})();

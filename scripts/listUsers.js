// scripts/listUsers.js
import prisma from "../src/lib/prisma.js";

async function main() {
  // Solo el host: la URL completa puede contener la contraseña.
  let host = "NO_DB";
  try { host = new URL(process.env.DATABASE_URL).hostname; } catch {}
  console.log("DATABASE_URL host:", host);
  const users = await prisma.user.findMany({ select: { id: true, email: true, role: true }, take: 50 });
  console.log("Usuarios en DB:", users);
  await prisma.$disconnect();
}
main().catch(e => { console.error(e); prisma.$disconnect(); process.exit(1); });


// scripts/env-which.js
// Muestra a qué HOST apunta cada conexión, nunca la URL completa (puede contener contraseñas).
const KEYS = ["DATABASE_URL", "DIRECT_URL", "SUPABASE_URL", "NEXTAUTH_URL"];

for (const key of KEYS) {
  const value = process.env[key];
  let host = "(no definida)";
  if (value) {
    try {
      const u = new URL(value);
      host = u.hostname + (u.port ? `:${u.port}` : "");
    } catch {
      host = "(URL inválida)";
    }
  }
  console.log(`${key.padEnd(14)} host = ${host}`);
}

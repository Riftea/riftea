// src/lib/env-guard.js
// Guarda de aislamiento: fuera de Vercel, impide arrancar si alguna variable
// apunta a servicios remotos (producción). Nunca imprime valores, solo hosts.
//
// Escape explícito (bajo tu responsabilidad): ALLOW_REMOTE_SERVICES=1

const LOCAL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
  "db", // nombre del servicio en docker-compose
  "host.docker.internal",
]);

// Variables con URL que, en local, solo pueden apuntar a hosts locales.
const URL_VARS = [
  "DATABASE_URL",
  "DIRECT_URL",
  "SUPABASE_URL",
  "NEXTAUTH_URL",
  "NEXT_PUBLIC_BASE_URL",
  "FRONT_BASE_URL",
];

function hostOf(value) {
  try {
    return new URL(String(value)).hostname || "(sin host)";
  } catch {
    return "(URL inválida)";
  }
}

export function isLocalUrl(value) {
  return LOCAL_HOSTS.has(hostOf(value));
}

/** La guarda aplica en cualquier lado salvo en Vercel o con escape explícito. */
export function isGuardActive(env = process.env) {
  return env.VERCEL !== "1" && env.ALLOW_REMOTE_SERVICES !== "1";
}

/** Devuelve la lista de violaciones (sin valores sensibles). */
export function findRemoteServiceViolations(env = process.env) {
  const violations = [];

  for (const key of URL_VARS) {
    const value = env[key];
    if (value && !isLocalUrl(value)) {
      violations.push(`${key} apunta a un host remoto (${hostOf(value)})`);
    }
  }

  // Las credenciales de usuarios de prueba de MP también empiezan con APP_USR-,
  // así que no se puede distinguir solo por el prefijo: se exige confirmación.
  const mpToken = env.MP_ACCESS_TOKEN;
  if (mpToken && !mpToken.startsWith("TEST-") && env.MP_TEST_ACCOUNT_CONFIRMED !== "1") {
    violations.push(
      "MP_ACCESS_TOKEN no es TEST- y no se confirmó que sea de un usuario de prueba (MP_TEST_ACCOUNT_CONFIRMED=1)"
    );
  }

  if (env.BLOB_READ_WRITE_TOKEN) {
    violations.push("BLOB_READ_WRITE_TOKEN está definido: las subidas irían a Vercel Blob");
  }

  return violations;
}

/** Lanza un error si hay servicios remotos configurados fuera de Vercel. */
export function assertLocalServices(context = "app", env = process.env) {
  if (env.VERCEL === "1") return;

  if (env.ALLOW_REMOTE_SERVICES === "1") {
    const violations = findRemoteServiceViolations(env);
    if (violations.length) {
      console.warn(
        `[env-guard] ALLOW_REMOTE_SERVICES=1 (${context}): se permiten servicios remotos:\n  - ` +
          violations.join("\n  - ")
      );
    }
    return;
  }

  const violations = findRemoteServiceViolations(env);
  if (violations.length) {
    throw new Error(
      `[env-guard] Arranque bloqueado (${context}): configuración con servicios remotos fuera de Vercel.\n  - ` +
        violations.join("\n  - ") +
        "\nUsá servicios locales o, si es intencional, definí ALLOW_REMOTE_SERVICES=1."
    );
  }
}

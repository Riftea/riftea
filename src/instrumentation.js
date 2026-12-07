// src/instrumentation.js
// Next.js ejecuta register() una vez al iniciar el servidor.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertLocalServices } = await import("./lib/env-guard.js");
  assertLocalServices("arranque del servidor");
}

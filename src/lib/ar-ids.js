// src/lib/ar-ids.js
// Validaciones de datos argentinos: DNI, CUIL/CUIT, CBU/CVU y alias.
// Funciones puras (sirven en servidor y navegador).

export function cleanDigits(v) {
  return String(v ?? "").replace(/\D/g, "");
}

/** DNI: 7 u 8 dígitos (acepta puntos y espacios). Devuelve el DNI limpio o null. */
export function normalizeDni(v) {
  const d = cleanDigits(v);
  if (d.length < 7 || d.length > 8) return null;
  const n = Number(d);
  if (n < 1000000 || n > 99999999) return null;
  return String(n);
}

/** Extrae el DNI de un CUIL/CUIT (XX-DNI-X). Sirve para cruzar transferencias. */
export function dniFromCuil(cuil) {
  const d = cleanDigits(cuil);
  if (d.length !== 11) return null;
  return normalizeDni(d.slice(2, 10));
}

function checkBlock(digits, weights) {
  const sum = weights.reduce((acc, w, i) => acc + Number(digits[i]) * w, 0);
  return (10 - (sum % 10)) % 10;
}

/** CBU/CVU: 22 dígitos con dos dígitos verificadores. */
export function isValidCbu(v) {
  const d = cleanDigits(v);
  if (d.length !== 22) return false;
  const b1 = d.slice(0, 8);
  const b2 = d.slice(8);
  return (
    checkBlock(b1, [7, 1, 3, 9, 7, 1, 3]) === Number(b1[7]) &&
    checkBlock(b2, [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]) === Number(b2[13])
  );
}

/** Alias bancario: 6 a 20 caracteres, letras, números, punto y guion. */
export function isValidAlias(v) {
  const t = String(v ?? "").trim();
  // Un alias siempre tiene letras: así un CBU mal tipeado (solo números) no pasa como alias
  return /^[a-z0-9.-]{6,20}$/i.test(t) && /[a-z]/i.test(t);
}

/**
 * Normaliza una cuenta de cobro. Devuelve { account, type } o null si no es válida.
 * type: CVU (empieza con 000), CBU o ALIAS.
 */
export function normalizePayoutAccount(v) {
  const raw = String(v ?? "").trim();
  const d = cleanDigits(raw);
  if (d.length === 22 && /^[\d\s-]+$/.test(raw)) {
    if (!isValidCbu(d)) return null;
    return { account: d, type: d.startsWith("000") ? "CVU" : "CBU" };
  }
  if (isValidAlias(raw)) return { account: raw.toUpperCase(), type: "ALIAS" };
  return null;
}

/** Para mostrar: ****1234 */
export function maskAccount(acc) {
  const s = String(acc || "");
  return s.length > 4 ? `${"•".repeat(Math.min(8, s.length - 4))}${s.slice(-4)}` : s;
}

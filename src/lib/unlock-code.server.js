// Código para desbloquear gratis un contenido (lo carga el superadmin). Sin tabla nueva: se guarda en
// settings con key "unlock_code:<productId>". Se compara sin mayúsculas, acentos ni espacios.
import prisma from "@/lib/prisma";

export const normCode = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 24);

const key = (productId) => `unlock_code:${productId}`;

export async function getUnlockCode(productId) {
  const row = await prisma.setting.findUnique({ where: { key: key(productId) } }).catch(() => null);
  return row?.value ? normCode(row.value) : "";
}

export async function setUnlockCode(productId, code) {
  const c = normCode(code);
  if (!c) {
    await prisma.setting.deleteMany({ where: { key: key(productId) } });
    return "";
  }
  await prisma.setting.upsert({ where: { key: key(productId) }, update: { value: c }, create: { key: key(productId), value: c } });
  return c;
}

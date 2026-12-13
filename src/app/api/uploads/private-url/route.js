// POST /api/uploads/private-url — pide permiso para subir un archivo privado DIRECTO al almacenamiento.
// Así el archivo no pasa por la función de Vercel (que corta los envíos de más de ~4,5 MB).
// Body: { prefix: "products" | "bonus", filename, size }
// Respuesta:
//   - Supabase: { ok, mode: "supabase", path, signedUrl, token }  → el navegador sube con PUT a signedUrl
//   - Disco (local): { ok, mode: "disk" } → el navegador usa /api/admin/upload como siempre
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { storageMode, safeRelPath, hasAllowedExtension, PRIVATE_MAX_BYTES, PRIVATE_MAX_MB } from "@/lib/private-storage";

const MAX = PRIVATE_MAX_BYTES; // se vuelve a controlar el tamaño real al guardar el producto
const PREFIXES = new Set(["products", "bonus"]);
const BUCKET = process.env.SUPABASE_BUCKET || "private-products";

function slugExt(name = "") {
  const s = String(name).toLowerCase().replace(/[^\w.\-]+/g, "-");
  const i = s.lastIndexOf(".");
  const ext = i > 0 ? s.slice(i, i + 8).replace(/[^.\w]/g, "") : "";
  return ext;
}

export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const prefix = String(body.prefix || "products");
  const size = Number(body.size) || 0;
  if (!PREFIXES.has(prefix)) return NextResponse.json({ error: "Destino inválido" }, { status: 400 });
  if (size <= 0 || size > MAX) {
    return NextResponse.json({ error: `El archivo tiene que pesar menos de ${PRIVATE_MAX_MB} MB.` }, { status: 413 });
  }

  if (!hasAllowedExtension(body.filename)) {
    return NextResponse.json({ error: "Tipo de archivo no permitido (PDF, ePub, ZIP, HTML, audio, video, imagen u Office)." }, { status: 415 });
  }

  if (storageMode() === "disk") return NextResponse.json({ ok: true, mode: "disk" });

  // Carpeta = id del usuario: un producto solo puede apuntar a archivos de su dueño (isOwnPrivatePath)
  const name = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}${slugExt(body.filename)}`;
  const path = safeRelPath(`${prefix}/${session.user.id}/${name}`);
  if (!path) return NextResponse.json({ error: "Ruta inválida" }, { status: 400 });

  try {
    const { supabaseAdmin } = await import("@/lib/supabaseServer");
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data?.signedUrl) throw new Error(error?.message || "sin URL");
    return NextResponse.json({ ok: true, mode: "supabase", path, signedUrl: data.signedUrl, token: data.token });
  } catch (e) {
    console.error("[private-url]", e);
    return NextResponse.json({ error: "No se pudo preparar la subida" }, { status: 500 });
  }
}

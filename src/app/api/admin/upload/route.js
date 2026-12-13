export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { uploadPrivate, hasAllowedExtension, PRIVATE_MAX_BYTES, PRIVATE_MAX_MB } from "@/lib/private-storage";

function slugify(name = "") {
  return String(name)
    .toLowerCase()
    .replace(/[^\w\-\.]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function uid() {
  // nombre único simple
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/**
 * POST /api/admin/upload
 * Content-Type: multipart/form-data
 * Campos:
 *  - file: File (obligatorio)
 *  - prefix: string opcional (ej. "products" / "bonus")
 *
 * Devuelve:
 *  { ok: true, path, size, mime }
 */
export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const form = await req.formData();
    const file = form.get("file");
    const prefix = String(form.get("prefix") || "uploads");

    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "Falta archivo 'file'" }, { status: 400 });
    }

    const MAX = PRIVATE_MAX_BYTES;
    if (!file.size || file.size > MAX) {
      return NextResponse.json({ error: `El archivo tiene que pesar menos de ${PRIVATE_MAX_MB} MB.` }, { status: 413 });
    }
    if (!hasAllowedExtension(file.name)) {
      return NextResponse.json({ error: "Tipo de archivo no permitido." }, { status: 415 });
    }
    const allowedPrefix = new Set(["products", "bonus", "uploads"]);
    if (!allowedPrefix.has(prefix)) {
      return NextResponse.json({ error: "Destino inválido" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const orig = slugify(file.name || "archivo.bin");
    const ext = orig.includes(".") ? orig.slice(orig.lastIndexOf(".")) : "";
    const name = `${uid()}${ext}`;
    // Carpeta = id completo del usuario: así un producto solo puede apuntar a archivos de su dueño
    const userFolder = session.user.id;
    const path = `${prefix}/${userFolder}/${name}`;

    try {
      await uploadPrivate(path, buffer, file.type || "application/octet-stream");
    } catch (error) {
      console.error("Upload error:", error);
      return NextResponse.json({ error: "No se pudo subir el archivo" }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      path,                 // ← guardá esto en Product.filePath o bonusFilePath
      size: buffer.length,
      mime: file.type || null,
    });
  } catch (err) {
    console.error("POST /api/admin/upload error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

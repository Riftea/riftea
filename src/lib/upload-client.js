"use client";
// Sube un archivo privado de producto. En producción va directo a Supabase Storage
// (sin pasar por Vercel, que corta a ~4,5 MB); en local usa /api/admin/upload.
// Devuelve la ruta privada para guardar en Product.filePath / bonusFilePath.
export async function uploadPrivateFile(file, { prefix = "products", onProgress } = {}) {
  const prep = await fetch("/api/uploads/private-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefix, filename: file.name || "archivo", size: file.size }),
  });
  const p = await prep.json().catch(() => ({}));
  if (!prep.ok) throw new Error(p?.error || "No se pudo preparar la subida");

  if (p.mode === "disk") {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("prefix", prefix);
    const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j?.path) throw new Error(j?.error || "No se pudo subir el archivo");
    onProgress?.(1);
    return j.path;
  }

  // PUT directo a la URL firmada (con progreso)
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", p.signedUrl);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`La subida falló (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Se cortó la conexión durante la subida"));
    xhr.send(file);
  });
  return p.path;
}

// Sube una imagen pública (vista previa / tapa). Pasa por /api/uploads, que la optimiza con sharp.
export async function uploadPublicImage(blob, name = "imagen.webp") {
  const fd = new FormData();
  fd.append("file", new File([blob], name, { type: blob.type || "image/webp" }));
  const res = await fetch("/api/uploads", { method: "POST", body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j?.ok) throw new Error(j?.error || "No se pudo subir la vista previa");
  return j.url;
}

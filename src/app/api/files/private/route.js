// GET /api/files/private?p=&e=&s= → descarga local firmada (solo modo disco, desarrollo)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import path from "path";
import { storageMode, readDiskSigned } from "@/lib/private-storage";

const MIME = {
  ".pdf": "application/pdf",
  ".epub": "application/epub+zip",
  ".zip": "application/zip",
  ".html": "text/html; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export async function GET(req) {
  if (storageMode() !== "disk") return new Response("No disponible", { status: 404 });
  const sp = new URL(req.url).searchParams;
  const n = sp.get("n") || "";
  const file = await readDiskSigned({ p: sp.get("p"), e: sp.get("e"), s: sp.get("s"), n });
  if (!file) return new Response("Link vencido o inválido", { status: 403 });
  const name = n || path.posix.basename(sp.get("p"));
  const ext = path.extname(sp.get("p") || "").toLowerCase();
  return new Response(file.buffer, {
    headers: {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": String(file.size),
      "Content-Disposition": `attachment; filename="${name.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

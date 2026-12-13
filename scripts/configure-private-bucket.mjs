// Ajusta el bucket privado de Supabase: privado, máximo 200 MB por archivo y solo tipos permitidos.
// Uso (con las variables de producción cargadas SOLO para este comando):
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/configure-private-bucket.mjs
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.SUPABASE_BUCKET || "private-products";
if (!url || !key) {
  console.error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });

const allowedMimeTypes = [
  "application/pdf", "application/epub+zip", "application/zip", "application/x-zip-compressed",
  "text/html", "audio/mpeg", "audio/wav", "audio/x-wav", "video/mp4",
  "image/png", "image/jpeg", "image/webp",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",
];

const { data: existing } = await sb.storage.getBucket(bucket);
const opts = { public: false, fileSizeLimit: "200MB", allowedMimeTypes };
const { error } = existing ? await sb.storage.updateBucket(bucket, opts) : await sb.storage.createBucket(bucket, opts);
if (error) {
  console.error("Error:", error.message);
  process.exit(1);
}
const { data } = await sb.storage.getBucket(bucket);
console.log(existing ? "Bucket actualizado:" : "Bucket creado:", {
  name: data?.name,
  public: data?.public,
  file_size_limit: data?.file_size_limit,
  allowed_mime_types: data?.allowed_mime_types?.length,
});

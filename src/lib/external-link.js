// Links externos permitidos para entregar contenido (en vez de subir el archivo).
// Lista cerrada: solo servicios de archivos conocidos (evita links a sitios raros o de phishing).
const HOSTS = [
  { re: /(^|\.)mega\.(nz|io)$/i, label: "Mega" },
  { re: /(^|\.)mediafire\.com$/i, label: "MediaFire" },
  { re: /^drive\.google\.com$/i, label: "Google Drive" },
  // Docs/Hojas/Presentaciones sí; Formularios no (se usan para pedir datos)
  { re: /^docs\.google\.com$/i, label: "Google Drive", path: /^\/(document|spreadsheets|presentation)\//i },
  { re: /(^|\.)dropbox\.com$/i, label: "Dropbox" },
  { re: /^dl\.dropboxusercontent\.com$/i, label: "Dropbox" },
  { re: /^(onedrive\.live\.com|1drv\.ms)$/i, label: "OneDrive" },
  { re: /\.sharepoint\.com$/i, label: "OneDrive" },
  { re: /(^|\.)icloud\.com$/i, label: "iCloud" },
  { re: /(^|\.)canva\.com$/i, label: "Canva", path: /^\/design\//i },
  { re: /(^|\.)notion\.(so|site)$/i, label: "Notion" },
  // Videos: YouTube "no listado" (solo watch, playlist y youtu.be)
  { re: /^(www\.|m\.)?youtube\.com$/i, label: "YouTube", path: /^\/(watch|playlist)$/i },
  { re: /^youtu\.be$/i, label: "YouTube" },
];

export const EXTERNAL_HOSTS_TEXT = "Mega, MediaFire, Google Drive, Dropbox, OneDrive, iCloud, Canva, Notion o YouTube";

/** Devuelve { url, label } si el link es https y de un servicio permitido; si no, null. */
export function normalizeExternalUrl(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 1000) return null;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const h = HOSTS.find((x) => x.re.test(u.hostname) && (!x.path || x.path.test(u.pathname)));
  if (!h) return null;
  return { url: u.toString(), label: h.label };
}

export function externalLabel(url) {
  return normalizeExternalUrl(url)?.label || "Link externo";
}

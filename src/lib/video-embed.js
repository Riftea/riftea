// Videos de sorteos desde cualquier red: YouTube, Instagram, TikTok y Facebook.
// parseVideoUrl(link) → { provider, label, embed, vertical } o { error } con un mensaje claro.

const YT_ID = /^[A-Za-z0-9_-]{6,20}$/;

export const VIDEO_SOURCES_TEXT = "YouTube, Instagram, TikTok o Facebook";

export function parseVideoUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  let u;
  try {
    u = new URL(s);
  } catch {
    return { error: `Pegá el link completo del video (${VIDEO_SOURCES_TEXT}).` };
  }
  if (u.protocol !== "https:" || u.username || u.password) return { error: "El link tiene que empezar con https://" };
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.|web\.)/, "");
  const parts = u.pathname.split("/").filter(Boolean);

  // YouTube
  if (host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com") {
    let id = null;
    let vertical = false;
    if (host === "youtu.be") id = parts[0];
    else if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "live", "embed"].includes(parts[0])) {
      id = parts[1];
      vertical = parts[0] === "shorts";
    }
    if (!id || !YT_ID.test(id)) return { error: "Ese link de YouTube no es de un video. Copiá el link desde “Compartir”." };
    return { provider: "youtube", label: "YouTube", vertical, id, embed: `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1` };
  }

  // Instagram (reels y publicaciones)
  if (host === "instagram.com") {
    const kind = parts[0];
    const code = parts[1];
    if (["reel", "reels", "p", "tv"].includes(kind) && /^[A-Za-z0-9_-]{5,40}$/.test(code || "")) {
      const path = kind === "p" ? "p" : "reel";
      return { provider: "instagram", label: "Instagram", vertical: true, embed: `https://www.instagram.com/${path}/${code}/embed` };
    }
    return { error: "Ese link de Instagram no es de un reel o publicación. Abrí el video → ⋯ → “Copiar enlace”." };
  }

  // TikTok
  if (host === "tiktok.com" || host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    if (host !== "tiktok.com") {
      return { shortlink: true, error: "Ese es un link corto de TikTok. Abrilo en el navegador y copiá el link completo (tiktok.com/@usuario/video/…)." };
    }
    const i = parts.indexOf("video");
    const id = i >= 0 ? parts[i + 1] : null;
    if (id && /^\d{8,25}$/.test(id)) {
      return { provider: "tiktok", label: "TikTok", vertical: true, embed: `https://www.tiktok.com/embed/v2/${id}` };
    }
    return { error: "Ese link de TikTok no es de un video (tiene que ser tiktok.com/@usuario/video/…)." };
  }

  // Facebook
  if (host === "facebook.com" || host === "fb.watch") {
    if (host === "fb.watch") {
      return { shortlink: true, error: "Ese es un link corto de Facebook. Abrí el video y copiá el link completo (facebook.com/…/videos/… o /reel/…)." };
    }
    const ok =
      parts.includes("videos") || parts[0] === "reel" || parts[0] === "watch" || (parts[0] === "share" && ["v", "r"].includes(parts[1]));
    if (!ok) return { error: "Ese link de Facebook no es de un video. Abrí el video → Compartir → “Copiar enlace”." };
    const clean = `https://www.facebook.com${u.pathname}${parts[0] === "watch" && u.searchParams.get("v") ? `?v=${u.searchParams.get("v")}` : ""}`;
    return {
      provider: "facebook",
      label: "Facebook",
      vertical: parts[0] === "reel" || parts[1] === "r",
      embed: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(clean)}&show_text=false`,
    };
  }

  return { error: `Por ahora aceptamos videos de ${VIDEO_SOURCES_TEXT}.` };
}

/** Links cortos que se pueden abrir en el servidor para llegar al link completo */
export function isResolvableShortlink(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    return u.protocol === "https:" && (h === "vm.tiktok.com" || h === "vt.tiktok.com" || h === "fb.watch" || (h === "facebook.com" && u.pathname.startsWith("/share/")));
  } catch {
    return false;
  }
}

/** true si el link es un video que sabemos mostrar */
export function isValidVideoUrl(raw) {
  const v = parseVideoUrl(raw);
  return !!(v && !v.error);
}

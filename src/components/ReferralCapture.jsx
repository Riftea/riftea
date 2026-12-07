"use client";
// Guarda el código de referido (?ref=CODIGO) en una cookie por 30 días,
// en cualquier página donde entre la persona.
import { useEffect } from "react";

export default function ReferralCapture() {
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      const code = String(ref || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 30);
      if (!code) return;
      const secure = window.location.protocol === "https:" ? "; secure" : "";
      document.cookie = `riftea_ref=${encodeURIComponent(code)}; max-age=${30 * 24 * 60 * 60}; path=/; samesite=lax${secure}`;
    } catch {}
  }, []);
  return null;
}

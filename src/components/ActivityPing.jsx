"use client";
// Avisa al servidor que el usuario está usando Riftea (para la actividad que ve el superadmin).
// Como mucho cada 30 minutos por navegador.
import { useEffect } from "react";
import { useSession } from "next-auth/react";

const EVERY = 30 * 60 * 1000;

export default function ActivityPing() {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    const key = `rf-ping:${userId}`;
    const ping = () => {
      let last = 0;
      try {
        last = Number(localStorage.getItem(key)) || 0;
      } catch {}
      if (Date.now() - last < EVERY) return;
      try {
        localStorage.setItem(key, String(Date.now()));
      } catch {}
      fetch("/api/me/ping", { method: "POST", keepalive: true }).catch(() => {});
    };
    ping();
    const onVis = () => document.visibilityState === "visible" && ping();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [status, userId]);
  return null;
}

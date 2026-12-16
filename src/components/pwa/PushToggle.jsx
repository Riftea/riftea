"use client";
// Activar / desactivar los avisos en este celu o navegador.
import { useEffect, useState } from "react";

const PUB = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

function keyToBytes(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function pushSupport() {
  if (typeof window === "undefined") return "no";
  if (!PUB) return "off"; // el servidor todavía no tiene las claves
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    return ios && !standalone ? "ios-install" : "no";
  }
  return "yes";
}

export default function PushToggle({ compact = false }) {
  const [support, setSupport] = useState("checking");
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const s = pushSupport();
    setSupport(s);
    if (s !== "yes") return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setOn(!!sub && Notification.permission === "granted"))
      .catch(() => {});
  }, []);

  async function enable() {
    setBusy(true);
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("No diste permiso. Podés activarlo en los ajustes del navegador.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(PUB) }));
      const r = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error || "No se pudo activar");
      setOn(true);
      setMsg("Listo: te vamos a avisar acá.");
    } catch (e) {
      setMsg(e.message || "No se pudo activar");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMsg("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setOn(false);
    } catch {
      setMsg("No se pudo desactivar");
    } finally {
      setBusy(false);
    }
  }

  if (support === "checking" || support === "off") return null;
  if (support === "no") {
    return compact ? null : <p className="text-sm text-muted">Este navegador no permite avisos. Probá desde Chrome o instalando la app.</p>;
  }
  if (support === "ios-install") {
    return (
      <p className="text-sm text-muted">
        En iPhone los avisos llegan con la app instalada: tocá <b>Compartir ⬆️</b> → <b>“Agregar a inicio”</b> y abrí Riftea desde ahí.
      </p>
    );
  }
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={on ? disable : enable}
        disabled={busy}
        className={`rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60 ${
          on ? "bg-hover ring-1 ring-line text-fg" : "bg-orange-500 text-white hover:bg-orange-600 dark:bg-violet-500 dark:hover:bg-violet-600"
        }`}
      >
        {busy ? "…" : on ? "🔕 Desactivar avisos en este celu" : "🔔 Activar avisos en este celu"}
      </button>
      {msg && <p className="text-xs text-muted">{msg}</p>}
    </div>
  );
}

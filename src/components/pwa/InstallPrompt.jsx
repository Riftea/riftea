"use client";
// En el celu: ofrece instalar Riftea como app (acceso directo en la pantalla de inicio).
// Android/Chrome: botón "Instalar". iPhone/Safari: cómo hacerlo con "Compartir → Agregar a inicio".
import { useEffect, useState } from "react";
import Tikito from "@/components/tikito/Tikito";
import PushToggle, { pushSupport } from "@/components/pwa/PushToggle";
import { useSession } from "next-auth/react";

const KEY = "riftea:instalar-oculto";
const SNOOZE_DAYS = 14;
const PUSH_KEY = "riftea:avisos-oculto";

export default function InstallPrompt() {
  const [mode, setMode] = useState(null); // null | "android" | "ios" | "push"
  const { status } = useSession();
  const [evt, setEvt] = useState(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const mobile = window.matchMedia("(pointer: coarse)").matches && window.innerWidth < 900;
    let snoozed = false;
    try {
      snoozed = Date.now() < Number(localStorage.getItem(KEY) || 0);
    } catch {}
    // Con la app ya instalada (o en el celu), una vez: ofrecer activar los avisos
    if (standalone || mobile) {
      let pushSnoozed = false;
      try {
        pushSnoozed = Date.now() < Number(localStorage.getItem(PUSH_KEY) || 0);
      } catch {}
      const canAsk = pushSupport() === "yes" && typeof Notification !== "undefined" && Notification.permission === "default";
      if (standalone && canAsk && !pushSnoozed) {
        const tp = setTimeout(() => setMode((m) => m || "push"), 3500);
        return () => clearTimeout(tp);
      }
    }
    if (standalone || !mobile || snoozed) return;

    const ua = navigator.userAgent || "";
    const ios = /iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    let t;
    if (ios) t = setTimeout(() => setMode("ios"), 4000);

    const onBip = (e) => {
      e.preventDefault();
      setEvt(e);
      t = setTimeout(() => setMode("android"), 2500);
    };
    const onInstalled = () => setMode(null);
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function later() {
    try {
      localStorage.setItem(mode === "push" ? PUSH_KEY : KEY, String(Date.now() + SNOOZE_DAYS * 86400000));
    } catch {}
    setMode(null);
  }

  async function install() {
    if (!evt) return;
    evt.prompt();
    await evt.userChoice.catch(() => null);
    setEvt(null);
    setMode(null);
  }

  if (!mode) return null;
  if (mode === "push" && status !== "authenticated") return null;
  return (
    <div className="fixed inset-x-3 bottom-3 z-[70] flex items-end gap-2 tikito-pop" role="dialog" aria-label="Instalar Riftea">
      <span className="shrink-0">
        <Tikito expr="festejo" size={54} />
      </span>
      <div className="min-w-0 flex-1 rounded-2xl border border-line bg-elev p-3.5 text-sm text-fg shadow-2xl">
        <b className="block">{mode === "push" ? "¿Te aviso cuando pase algo? 🔔" : "Tené Riftea como app 📲"}</b>
        {mode === "push" ? (
          <p className="mt-0.5 mb-2 text-xs text-muted">Cuando ganás, cuando se sortea o cuando te compran.</p>
        ) : mode === "android" ? (
          <p className="mt-0.5 text-xs text-muted">Se abre más rápido desde tu pantalla de inicio.</p>
        ) : (
          <p className="mt-0.5 text-xs text-muted">
            Tocá <b>Compartir</b> <span aria-hidden>⬆️</span> abajo y después <b>“Agregar a inicio”</b>.
          </p>
        )}
        {mode === "push" && <PushToggle compact />}
        <div className="mt-2.5 flex gap-2">
          {mode === "android" && (
            <button type="button" onClick={install} className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 dark:bg-violet-500 dark:hover:bg-violet-600">
              Instalar
            </button>
          )}
          <button type="button" onClick={later} className="rounded-xl bg-hover px-4 py-2 text-sm font-semibold">
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}

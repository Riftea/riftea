"use client";
// "Ver ocultos": interruptor del superadmin para ver en los listados el contenido
// y los sorteos ocultos (que el resto solo abre con el link). Se guarda en este navegador.
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

export const HIDDEN_VIEW_KEY = "riftea:ver-ocultos";
const EVENT = "riftea:ver-ocultos";

export function readHiddenView() {
  try {
    return localStorage.getItem(HIDDEN_VIEW_KEY) === "1";
  } catch {
    return false;
  }
}

export function setHiddenView(on) {
  try {
    if (on) localStorage.setItem(HIDDEN_VIEW_KEY, "1");
    else localStorage.removeItem(HIDDEN_VIEW_KEY);
  } catch {}
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

/** true solo si el usuario es SUPERADMIN y tiene activado "ver ocultos". */
export function useHiddenView() {
  const { data: session } = useSession();
  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(readHiddenView());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return { isSuper, showHidden: isSuper && on, setShowHidden: setHiddenView };
}

"use client";
// Botón del superadmin: hace sonar el celu cada 30 s hasta que abre el regalo (máximo 10 minutos)
import { useEffect, useRef, useState } from "react";

const EVERY = 30_000;
const MAX = 20;

export default function AvisarCelu({ userId, devices, onOpened }) {
  const [on, setOn] = useState(false);
  const [n, setN] = useState(0);
  const [msg, setMsg] = useState("");
  const opened = useRef(onOpened);
  opened.current = onOpened;

  useEffect(() => {
    if (!on) return;
    let alive = true;
    let timer;
    let lock;
    let count = 0;
    let fails = 0;
    // Que no se apague la pantalla: si se apaga, el navegador frena los avisos
    navigator.wakeLock?.request("screen").then((l) => (alive ? (lock = l) : l.release())).catch(() => {});
    const stop = (text) => {
      setMsg(text);
      setOn(false);
    };
    const ping = async () => {
      const r = await fetch("/api/admin/carta/avisar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }) }).catch(() => null);
      const j = await r?.json().catch(() => null);
      if (!alive) return;
      if (r?.ok && j?.opened) {
        stop("🎉 ¡Lo abrió!");
        opened.current?.();
        return;
      }
      if (r?.ok && j?.sent > 0) {
        fails = 0;
        setN(++count);
      } else if (++fails >= 3) return stop("No le está llegando. Fijate que tenga los avisos activados en su celu.");
      if (count >= MAX) return stop("Pasaron 10 minutos y no lo abrió. Podés volver a intentar.");
      timer = setTimeout(ping, EVERY);
    };
    ping();
    return () => {
      alive = false;
      clearTimeout(timer);
      lock?.release().catch(() => {});
    };
  }, [on, userId]);

  if (!devices) return <p className="rounded-xl bg-amber-500/15 p-3 text-sm font-semibold text-amber-800 dark:text-amber-200">📵 No tiene los avisos activados en ningún celu. Se activan desde su cuenta, en su teléfono.</p>;
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => {
          setN(0);
          setMsg("");
          setOn(!on);
        }}
        className={`w-full rounded-xl px-4 py-3 font-black text-white ${on ? "bg-zinc-600" : "bg-[#b8141f]"}`}
      >
        {on ? "Parar" : "📲 Avisarle al celu cada 30 segundos"}
      </button>
      <p role="status" className="text-sm text-muted">{on ? `Avisos enviados: ${n}. Dejá esta pantalla abierta.` : msg || "Suena hasta que lo abra, como mucho 10 minutos."}</p>
    </div>
  );
}

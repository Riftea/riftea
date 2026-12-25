"use client";
// 🎅 Aviso grande, rojo y verde: solo lo ve quien tiene algo de Papá Noel sin abrir.
// Cada 30 segundos vuelve a saltar (con sonido y vibración) hasta que lo abre.
// Mientras juega no queda fijo: se asoma 7 segundos y se va, así no tapa el juego.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import useCarta from "@/components/carta/useCarta";
import { sfx } from "@/lib/sfx";

const EVERY = 30_000;
const PEEK = 7_000;

export default function CartaAviso() {
  const c = useCarta();
  const path = usePathname() || "/";
  const on = !!c && !c.opened && !path.startsWith("/carta") && !path.startsWith("/admin");
  const playing = path.startsWith("/jugar");
  const [round, setRound] = useState(0);
  const [peek, setPeek] = useState(false);

  useEffect(() => {
    if (!on) return;
    let hide;
    const jump = () => {
      if (document.hidden) return;
      setRound((n) => n + 1);
      setPeek(true);
      clearTimeout(hide);
      hide = setTimeout(() => setPeek(false), PEEK);
      sfx.legendary();
      try {
        navigator.vibrate?.([120, 80, 120, 80, 240]);
      } catch {}
    };
    const t = setInterval(jump, EVERY);
    return () => {
      clearInterval(t);
      clearTimeout(hide);
    };
  }, [on]);

  if (!on || (playing && !peek)) return null;
  return (
    <div key={round} className="rf-xmas-jump pointer-events-none fixed inset-x-4 top-24 z-[70] mx-auto max-w-md">
      <Link href="/carta" className="rf-xmas rf-xmas-on pointer-events-auto flex items-center gap-4 rounded-3xl px-5 py-5">
        <span className="text-6xl leading-none" aria-hidden="true">🎅</span>
        <span className="min-w-0 text-left text-2xl font-black uppercase leading-tight">
          ¡{c.name}! Papá Noel te dejó algo
          <span className="mt-1.5 block text-base font-bold">👉 Tocá acá, es solo para vos</span>
        </span>
      </Link>
    </div>
  );
}

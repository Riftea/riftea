"use client";
import { useState } from "react";

// Bloque de prompt con botón Copiar
export default function CopyBlock({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}
        className="absolute right-2 top-2 rounded-lg bg-orange-500 px-3 py-1 text-xs font-bold text-white"
      >
        {ok ? "✓ Copiado" : "Copiar"}
      </button>
      <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-zinc-900 p-4 pt-10 text-[13px] text-zinc-100">{text}</pre>
    </div>
  );
}

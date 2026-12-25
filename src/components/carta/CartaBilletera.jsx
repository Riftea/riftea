"use client";
// En la billetera: el regalo de Papá Noel y los botones para mandárselo a mamá o papá
import { useEffect, useState } from "react";
import { formatARS } from "@/lib/commerce";

const NAME = { mama: "mamá", papa: "papá" };

export default function CartaBilletera() {
  const [c, setC] = useState(null);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/me/carta", { cache: "no-store" }).then((r) => r.json()).then((j) => setC(j.carta || null)).catch(() => {});
  }, []);

  if (!c?.opened) return null;

  async function send() {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/me/carta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: pick }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok) setC(j.carta);
    else setErr(j?.error || "Probá de nuevo");
    setBusy(false);
  }

  const btn = "min-h-14 flex-1 rounded-2xl px-4 text-lg font-black transition active:scale-95 disabled:opacity-60";
  return (
    <section id="gift-card" className="scroll-mt-24 space-y-2">
      <h2 className="text-lg font-bold">Gift Card</h2>
      <div className="space-y-4 rounded-2xl bg-[#a31722] p-5 text-center text-white ring-2 ring-[#d9a93f]">
      <div>
        <h3 className="text-lg font-black">🎅 REGALO DE PAPÁ NOEL</h3>
        <div className="text-5xl font-black tracking-tight">{formatARS(c.amountCents).replace(/,00$/, "")}</div>
      </div>
      {c.to ? (
        <p className="text-lg font-bold">{c.paid ? `¡LISTO! YA LO TIENE ${NAME[c.to].toUpperCase()}. ¡A ELEGIR TU REGALO!` : `¡MUY BIEN! VA EN CAMINO A ${NAME[c.to].toUpperCase()}.`}</p>
      ) : pick ? (
        <>
          <p className="text-lg font-bold">¿SE LO MANDAMOS A {NAME[pick].toUpperCase()}?</p>
          <div className="flex gap-3">
            <button disabled={busy} onClick={() => setPick(null)} className={`${btn} bg-white/20`}>NO</button>
            <button disabled={busy} onClick={send} className={`${btn} bg-[#d9a93f] text-[#3a2604]`}>{busy ? "ENVIANDO…" : "¡SÍ!"}</button>
          </div>
        </>
      ) : (
        <>
          <p className="text-lg font-bold">¿QUIÉN TE COMPRA EL REGALO?</p>
          <div className="flex gap-3">
            <button onClick={() => setPick("mama")} className={`${btn} bg-white text-[#a31722]`}>MAMÁ</button>
            <button onClick={() => setPick("papa")} className={`${btn} bg-white text-[#a31722]`}>PAPÁ</button>
          </div>
        </>
      )}
      {err && <p role="alert" className="font-bold">{err}</p>}
      </div>
    </section>
  );
}

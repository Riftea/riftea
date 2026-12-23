"use client";
// Barra fija abajo: carrito, total, tickets de regalo e "Ir a pagar".
// Mientras el comprador paga en la otra pestaña, pregunta a MP cada pocos segundos.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import { useCart, setQty, clearCart, startCheckout } from "@/lib/cart";
import { formatARS } from "@/lib/commerce";
import useRaffleConfig from "@/hooks/useRaffleConfig";

export default function CartBar() {
  const { data: session, status } = useSession();
  const { lines, totalCents } = useCart();
  const { ticketPrice } = useRaffleConfig();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState("idle"); // idle | starting | waiting | done | error
  const [msg, setMsg] = useState("");
  const timer = useRef(null);

  const tickets = ticketPrice ? Math.floor(totalCents / (ticketPrice * 100)) : 0;

  useEffect(() => () => clearInterval(timer.current), []);

  function poll() {
    clearInterval(timer.current);
    const startedAt = Date.now();
    const check = async () => {
      if (Date.now() - startedAt > 20 * 60 * 1000) {
        clearInterval(timer.current);
        return;
      }
      try {
        const res = await fetch("/api/me/purchases/reconcile", { method: "POST" });
        const j = await res.json().catch(() => ({}));
        if (res.ok && j.approved > 0) {
          clearInterval(timer.current);
          clearCart();
          setPhase("done");
        }
      } catch {}
    };
    timer.current = setInterval(() => {
      if (document.visibilityState === "visible") check();
    }, 5000);
  }

  async function pay() {
    if (status !== "authenticated") {
      signIn(undefined, { callbackUrl: window.location.href });
      return;
    }
    setPhase("starting");
    setMsg("");
    try {
      await startCheckout(lines, { email: session?.user?.email });
      setPhase("waiting");
      poll();
    } catch (e) {
      setPhase("error");
      setMsg(e.message);
    }
  }

  if (phase === "done") {
    return (
      <div className="fixed inset-x-0 bottom-0 z-40 bg-emerald-600 text-white shadow-[0_-8px_24px_rgba(0,0,0,0.35)]">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
          <span className="font-bold">🎉 ¡Pago acreditado! Ya tenés tu compra y tus tickets.</span>
          <div className="ml-auto flex gap-2">
            <Link href="/mis-compras" className="px-4 py-2 rounded-xl bg-white text-emerald-700 font-bold">⬇ Descargar</Link>
            <Link href="/sorteos" className="px-4 py-2 rounded-xl bg-emerald-800 font-semibold">Usar mis tickets</Link>
            <button onClick={() => setPhase("idle")} className="px-2 text-fg/85" aria-label="Cerrar">✕</button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "waiting") {
    return (
      <div className="fixed inset-x-0 bottom-0 z-40 bg-elev/95 backdrop-blur border-t border-line text-fg">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
          <span className="inline-block h-4 w-4 rounded-full border-2 border-line border-t-orange-500 animate-spin" />
          <span className="font-semibold">Esperando tu pago en Mercado Pago…</span>
          <span className="text-sm text-muted">Cuando termines, volvé a esta pestaña: se acredita solo.</span>
          <button onClick={() => { clearInterval(timer.current); setPhase("idle"); }} className="ml-auto text-sm underline text-muted">
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  if (lines.length === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-elev/95 backdrop-blur text-fg shadow-[0_-8px_24px_rgba(0,0,0,0.12)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.35)]">
      {open && (
        <div className="max-w-6xl mx-auto px-4 pt-3 space-y-2 max-h-[45vh] overflow-y-auto">
          {lines.map((it) => (
            <div key={it.id} className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold truncate">{it.title}</div>
                <div className="text-xs text-muted">{formatARS(it.unitPrice)} c/u</div>
              </div>
              <div className="flex items-center rounded-lg bg-hover overflow-hidden">
                <button onClick={() => setQty(it.id, it.quantity - 1)} className="w-8 h-8 font-bold hover:bg-hover" aria-label="Restar">
                  {it.quantity <= 1 ? "🗑" : "−"}
                </button>
                <span className="w-8 text-center text-sm font-semibold tabular-nums">{it.quantity}</span>
                <button onClick={() => setQty(it.id, it.quantity + 1)} className="w-8 h-8 font-bold hover:bg-hover" aria-label="Sumar">+</button>
              </div>
              <div className="w-24 text-right text-sm font-mono">{formatARS(it.unitPrice * it.quantity)}</div>
            </div>
          ))}
          <hr className="border-line" />
        </div>
      )}
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-3 flex items-center gap-2 sm:gap-3">
        <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 text-left min-w-0 flex-1 sm:flex-none">
          <span className="relative text-2xl">
            🛒
            <span className="absolute -top-1 -right-2 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-orange-500 text-white text-[10px] font-bold flex items-center justify-center">
              {lines.reduce((s, x) => s + x.quantity, 0)}
            </span>
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold whitespace-nowrap">{open ? "Ocultar" : "Carrito"}</span>
            {tickets > 0 && <span className="block text-xs text-amber-800 dark:text-amber-200 whitespace-nowrap">🎟 +{tickets} {tickets === 1 ? "ticket" : "tickets"}</span>}
          </span>
        </button>
        <div className="ml-auto text-right shrink-0">
          <div className="text-[11px] text-muted leading-none">Total</div>
          <div className="text-base sm:text-lg font-extrabold font-mono whitespace-nowrap">{formatARS(totalCents)}</div>
        </div>
        <button
          onClick={pay}
          disabled={phase === "starting"}
          className="shrink-0 whitespace-nowrap px-4 sm:px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold shadow disabled:opacity-60"
        >
          {phase === "starting" ? "Abriendo…" : "Pagar →"}
        </button>
      </div>
      {phase === "error" && <div className="max-w-6xl mx-auto px-4 pb-3 text-sm text-red-700 dark:text-red-300">{msg}</div>}
    </div>
  );
}

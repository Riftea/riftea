"use client";
// Saldo: canje por chances de a $2.000 (lo principal) y retiro (secundario).
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatARS } from "@/lib/commerce";

export default function WalletCard() {
  const [w, setW] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/me/wallet", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setW(j);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function redeem(quantity) {
    setBusy("redeem");
    setMsg(null);
    try {
      const r = await fetch("/api/me/wallet/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo canjear");
      setMsg({ ok: true, text: `🎟 ¡Listo! Sumaste ${j.chances} ${j.chances === 1 ? "chance" : "chances"}.` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy("");
    }
  }

  async function withdraw() {
    setBusy("withdraw");
    setMsg(null);
    setConfirmWithdraw(false);
    try {
      const r = await fetch("/api/me/wallet/withdraw", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo pedir");
      setMsg({ ok: true, text: `Pedido enviado: te transferimos ${formatARS(j.amountCents)} en los próximos días.` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy("");
    }
  }

  if (!w) return <div className="h-40 rounded-2xl bg-card animate-pulse" />;

  const price = w.chancePriceCents || 200000;
  const bal = Math.max(0, w.balanceCents);
  const can = Math.floor(bal / price);
  const pct = Math.min(100, Math.round(((bal % price) / price) * 100));
  const toNext = price - (bal % price);

  return (
    <div className="rounded-2xl p-5 bg-gradient-to-br from-violet-500/15 via-fuchsia-500/10 to-amber-400/15 dark:from-violet-600/30 dark:via-fuchsia-600/20 dark:to-amber-500/20 ring-1 ring-violet-400/30 dark:ring-violet-300/30 text-fg space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted">Tu billetera Riftea</div>
          <div className={`text-4xl font-extrabold tabular-nums ${w.balanceCents < 0 ? "text-red-700 dark:text-red-300" : ""}`}>{formatARS(w.balanceCents)}</div>
          {w.onHoldCents > 0 && (
            <div className="text-xs text-muted">
              {formatARS(w.withdrawableCents)} para transferir · {formatARS(w.onHoldCents)} se libera en hasta {w.holdDays} días
            </div>
          )}
        </div>
        {can > 0 && (
          <div className="rounded-full bg-amber-300 px-3 py-1 text-sm font-extrabold text-amber-950">
            ¡Alcanza para {can} {can === 1 ? "chance" : "chances"}!
          </div>
        )}
      </div>

      {can === 0 && (
        <div>
          <div className="h-3 rounded-full bg-hover overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-500 transition-[width] duration-700" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 text-xs text-muted">Te faltan {formatARS(toNext)} para tu próxima chance.</div>
        </div>
      )}

      <div className="grid sm:grid-cols-[1fr_auto] gap-2">
        <button
          onClick={() => redeem(1)}
          disabled={can < 1 || !!busy}
          className="rounded-xl py-3 px-4 font-extrabold text-slate-900 bg-gradient-to-r from-yellow-300 via-lime-400 to-emerald-400 disabled:via-transparent disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed"
        >
          {busy === "redeem" ? "Canjeando…" : "🎟 Canjear por 1 chance"}
        </button>
        {can > 1 && (
          <button
            onClick={() => redeem(can)}
            disabled={!!busy}
            className="rounded-xl py-3 px-4 font-bold bg-hover hover:bg-black/10 dark:hover:bg-white/20 disabled:opacity-50"
          >
            Canjear todo ({can})
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>Cada chance vale {formatARS(price)} de saldo y sirve para cualquier sorteo (5 chances = 1 ticket).</span>
        {w.pendingWithdraw ? (
          <span className="text-amber-800 dark:text-amber-200">Transferencia en curso: {formatARS(w.pendingWithdraw.amountCents)}</span>
        ) : w.withdrawableCents >= w.minWithdrawCents ? (
          confirmWithdraw ? (
            <span className="flex items-center gap-2">
              ¿Transferir {formatARS(w.withdrawableCents)} a tu cuenta?
              <button onClick={withdraw} className="rounded bg-black/10 dark:bg-white/20 px-2 py-0.5 font-semibold">Sí</button>
              <button onClick={() => setConfirmWithdraw(false)} className="underline">No</button>
            </span>
          ) : (
            <button onClick={() => setConfirmWithdraw(true)} disabled={!!busy} className="underline hover:text-fg">
              o pedir transferencia
            </button>
          )
        ) : (
          <span>Transferencia desde {formatARS(w.minWithdrawCents)} liberados</span>
        )}
      </div>

      {msg && (
        <div className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-500/20 text-emerald-900 dark:text-emerald-100" : "bg-red-500/20 text-red-900 dark:text-red-100"}`}>
          {msg.text}
          {msg.ok && msg.text.startsWith("🎟") && (
            <Link href="/sorteos" className="ml-2 underline font-semibold">Usarlo en un sorteo →</Link>
          )}
          {!msg.ok && msg.text.includes("CBU") && (
            <Link href="/perfil" className="ml-2 underline font-semibold">Ir a Mi perfil</Link>
          )}
        </div>
      )}
    </div>
  );
}

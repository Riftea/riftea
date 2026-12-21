"use client";
// Pagar un pedido por transferencia: monto exacto, alias y titular. "Ya transferí" avisa al equipo.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import { clearCart } from "@/lib/cart";

const fmt = (c) => `$${(c / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function CopyRow({ label, value, big }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-hover px-4 py-3">
      <div className="min-w-0">
        <div className="text-xs text-muted">{label}</div>
        <div className={`truncate font-extrabold tabular-nums ${big ? "text-2xl" : "text-lg"}`}>{value}</div>
      </div>
      <button
        onClick={() => navigator.clipboard?.writeText(String(value).replace(/^\$/, "")).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}
        className="shrink-0 rounded-lg bg-orange-500 px-3 py-2 text-sm font-bold text-white hover:bg-orange-600"
      >
        {ok ? "✓ Copiado" : "Copiar"}
      </button>
    </div>
  );
}

// Monto destacado: los centavos en grande y titilando, flecha y aviso de no redondear.
function AmountBox({ cents }) {
  const [ok, setOk] = useState(false);
  const pesos = Math.floor(cents / 100);
  const cc = String(cents % 100).padStart(2, "0");
  const plain = `${pesos},${cc}`; // sin puntos de miles: se pega bien en las apps de banco
  const copy = () =>
    navigator.clipboard?.writeText(plain).then(() => {
      setOk(true);
      setTimeout(() => setOk(false), 2000);
    });
  return (
    <div className="space-y-2">
      <style>{`
        @keyframes rf-blink { 0%,100% { opacity: 1 } 50% { opacity: .25 } }
        @keyframes rf-ring { 0%,100% { box-shadow: 0 0 0 0 rgba(249,115,22,.65) } 50% { box-shadow: 0 0 0 8px rgba(249,115,22,0) } }
        @keyframes rf-bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(6px) } }
      `}</style>
      <div className="text-center text-sm font-extrabold uppercase tracking-wide text-orange-600 dark:text-orange-400">
        Copiá este monto exacto
        <div className="text-3xl leading-none" style={{ animation: "rf-bounce 0.9s ease-in-out infinite" }}>⬇️</div>
      </div>
      <button
        onClick={copy}
        className="w-full rounded-2xl border-4 border-orange-500 bg-orange-500/10 px-4 py-4 text-center"
        style={{ animation: "rf-ring 1.2s ease-in-out infinite" }}
      >
        <div className="font-black tabular-nums leading-none">
          <span className="text-4xl">${pesos.toLocaleString("es-AR")}</span>
          <span className="text-5xl text-red-600 dark:text-red-400" style={{ animation: "rf-blink 1s steps(2, start) infinite" }}>,{cc}</span>
        </div>
        <div className={`mx-auto mt-3 w-fit rounded-xl px-5 py-2 text-base font-extrabold text-white ${ok ? "bg-emerald-600" : "bg-orange-500"}`}>
          {ok ? "✓ Copiado, pegalo en tu banco" : "📋 Tocá para copiar"}
        </div>
      </button>
      <p className="rounded-xl bg-red-500/10 px-3 py-2 text-center text-sm font-bold text-red-700 dark:text-red-300">
        ⚠️ No redondees. Si mandás ${pesos.toLocaleString("es-AR")} sin los <span className="underline">,{cc}</span>, no podemos reconocer tu pago.
      </p>
    </div>
  );
}

export default function PagarPage() {
  const { id } = useParams();
  const { status } = useSession();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/checkout/transfer/${id}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) setErr(j.error || "No se encontró el pedido");
    else setD(j);
  }, [id]);

  useEffect(() => {
    if (status === "authenticated") load();
  }, [status, load]);

  // Mientras espera la confirmación, revisa cada 15 s
  useEffect(() => {
    if (!d || d.status !== "pending") return;
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [d, load]);

  useEffect(() => {
    if (d) clearCart();
  }, [d]);

  async function sent() {
    setBusy(true);
    const r = await fetch(`/api/checkout/transfer/${id}`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setErr(j.error || "No se pudo avisar");
    else load();
  }

  if (status === "unauthenticated") {
    return (
      <div className="min-h-screen bg-app pt-28 px-4 text-center text-fg">
        <button onClick={() => signIn()} className="rounded-xl bg-orange-500 px-5 py-3 font-bold text-white">Iniciar sesión</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-md px-4 py-8 space-y-4">
        <h1 className="text-2xl font-extrabold">Pagar por transferencia</h1>
        {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{err}</p>}
        {!d && !err && <p className="text-muted">Cargando…</p>}

        {d && d.status === "approved" && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-3">
            <div className="text-lg font-bold">✅ ¡Pago confirmado!</div>
            <p className="text-sm">Ya tenés tu compra.</p>
            <Link href="/mis-compras" className="block rounded-xl bg-emerald-600 px-4 py-3 text-center font-bold text-white">Ir a Mis compras</Link>
          </div>
        )}

        {d && ["expired", "rejected"].includes(d.status) && (
          <div className="rounded-2xl border border-line bg-card p-5 space-y-2">
            <div className="font-bold">{d.status === "expired" ? "Este pedido venció" : "No pudimos confirmar este pago"}</div>
            <p className="text-sm text-muted">
              Si ya transferiste, escribinos desde <Link href="/ayuda" className="underline">Ayuda</Link> con el comprobante. Si no, podés volver a comprarlo.
            </p>
          </div>
        )}

        {d && d.status === "pending" && (
          <>
            <div className="rounded-2xl border border-line bg-card p-4 space-y-3">
              <AmountBox cents={d.amountCents} />
              <CopyRow label={/^\d{22}$/.test(d.alias || "") ? "CVU / CBU" : "Alias"} value={d.alias} />
              {d.holder && <div className="px-1 text-sm text-muted">A nombre de <b className="text-fg">{d.holder}</b>{d.bank ? ` · ${d.bank}` : ""}</div>}
              <div className="px-1 text-sm text-muted">Pedido <b className="text-fg">{d.code}</b> (si podés, ponelo en el concepto)</div>
            </div>

            <div className="rounded-2xl border border-line bg-card p-4 text-sm">
              <div className="mb-1 font-semibold">Tu pedido</div>
              {d.items.map((it, k) => (
                <div key={k} className="text-muted">{it.quantity > 1 ? `${it.quantity} × ` : ""}{it.title}</div>
              ))}
            </div>

            {d.sent ? (
              <div className="rounded-2xl border border-amber-400/50 bg-amber-400/10 p-4 text-sm space-y-1">
                <div className="font-bold">⏳ Estamos confirmando tu pago</div>
                <p>Te avisamos con una notificación apenas lo veamos. Suele ser en el día. Podés cerrar esta página.</p>
              </div>
            ) : (
              <>
                <button
                  onClick={sent}
                  disabled={busy}
                  className="w-full rounded-xl bg-orange-500 px-4 py-3.5 text-lg font-extrabold text-white hover:bg-orange-600 disabled:opacity-60"
                >
                  {busy ? "…" : `Ya transferí ${fmt(d.amountCents)}`}
                </button>
                <p className="text-center text-xs text-muted">
                  Tenés hasta el {new Date(d.expiresAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })} para pagar.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

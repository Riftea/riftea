"use client";
// Datos personales y de cobro: DNI (una sola vez) y CBU/CVU o alias.
import { useEffect, useState } from "react";

function mask(acc) {
  const s = String(acc || "");
  return s.length > 4 ? `${"•".repeat(Math.min(8, s.length - 4))}${s.slice(-4)}` : s;
}

export default function IdentityPayoutCard() {
  const [data, setData] = useState(null);
  const [dni, setDni] = useState("");
  const [account, setAccount] = useState("");
  const [holder, setHolder] = useState("");
  const [editingPayout, setEditingPayout] = useState(false);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const r = await fetch("/api/users/me/identity", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setData(j);
  }
  useEffect(() => {
    load();
  }, []);

  async function save(body) {
    setSaving(true);
    setMsg(null);
    try {
      const r = await fetch("/api/users/me/identity", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo guardar");
      setData(j);
      setEditingPayout(false);
      setMsg({ ok: true, text: "Guardado." });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  }

  if (!data) return null;
  const input = "w-full rounded-xl px-4 py-2.5 bg-white/10 border border-white/20 text-white placeholder-white/40";

  return (
    <div className="bg-white/10 backdrop-blur-lg rounded-3xl p-8 border border-white/20 space-y-6">
      <h3 className="text-2xl font-bold text-white">Datos personales y de cobro</h3>

      {/* DNI */}
      <div className="space-y-2">
        <div className="text-white font-medium">DNI</div>
        {data.dni ? (
          <p className="text-white/80 text-sm">
            {data.dni} · <span className="text-white/60">Para cambiarlo, escribí a soporte.</span>
          </p>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2">
            <input className={input} inputMode="numeric" placeholder="Ej. 30123456" value={dni} onChange={(e) => setDni(e.target.value)} />
            <button
              onClick={() => save({ dni })}
              disabled={saving || !dni.trim()}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium disabled:opacity-50"
            >
              Guardar
            </button>
          </div>
        )}
        <p className="text-white/60 text-xs">Se pide para participar. No se muestra a nadie.</p>
      </div>

      {/* Cobro */}
      <div className="space-y-2">
        <div className="text-white font-medium">Cuenta para cobrar (CBU, CVU o alias)</div>
        {data.payoutAccount && !editingPayout ? (
          <p className="text-white/80 text-sm">
            {data.payoutAccountType} {data.payoutAccountType === "ALIAS" ? data.payoutAccount : mask(data.payoutAccount)} · titular{" "}
            {data.payoutHolder}{" "}
            <button onClick={() => setEditingPayout(true)} className="underline text-white/70 ml-2">
              Cambiar
            </button>
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2">
            <input className={input} placeholder="CBU/CVU (22 números) o alias" value={account} onChange={(e) => setAccount(e.target.value)} />
            <input className={input} placeholder="Nombre del titular" value={holder} onChange={(e) => setHolder(e.target.value)} />
            <button
              onClick={() => save({ payoutAccount: account, payoutHolder: holder })}
              disabled={saving || !account.trim() || !holder.trim()}
              className="sm:col-span-2 px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-medium disabled:opacity-50"
            >
              Guardar cuenta de cobro
            </button>
          </div>
        )}
        <p className="text-white/60 text-xs">
          Obligatoria para organizar sorteos o vender contenido. Ahí recibís lo recaudado y las comisiones de referidos.
        </p>
      </div>

      {msg && <p className={`text-sm ${msg.ok ? "text-green-200" : "text-red-200"}`}>{msg.text}</p>}
    </div>
  );
}

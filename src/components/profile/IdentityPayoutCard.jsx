"use client";
// Datos personales y de cobro: DNI (una sola vez) y CBU/CVU o alias.
import { useEffect, useState } from "react";
import VerifiedBadge from "@/components/ui/VerifiedBadge";

function mask(acc) {
  const s = String(acc || "");
  return s.length > 4 ? `${"•".repeat(Math.min(8, s.length - 4))}${s.slice(-4)}` : s;
}

const input =
  "w-full rounded-lg px-4 py-2.5 bg-hover border border-line text-fg placeholder:text-subtle " +
  "focus:outline-none focus:border-orange-400/70 focus:ring-2 focus:ring-orange-500/20 transition";
const label = "block text-sm font-medium text-fg mb-1.5";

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

  return (
    <section className="rounded-2xl border border-line bg-card backdrop-blur-md p-6 sm:p-7">
      <h3 className="text-xl sm:text-2xl font-bold text-fg">Datos personales y de cobro</h3>
      <p className="text-muted text-sm mt-1 mb-4">Información confidencial para retiros y verificación</p>

      {/* Estado de verificación (organizadores y vendedores) */}
      {data && (
        <div className="mb-6 rounded-xl bg-hover/60 ring-1 ring-line px-4 py-3 text-sm">
          {data.isVerified ? (
            <div className="flex flex-wrap items-center gap-2 text-fg">
              <VerifiedBadge /> Tu cuenta está verificada: el ✓ aparece en tus sorteos y en tu tienda.
            </div>
          ) : (
            <div className="text-muted">
              <b className="text-fg">Cuenta sin verificar.</b> Si organizás sorteos o vendés contenido, cargá tu DNI y tus datos de cobro:
              Riftea los revisa y te da el ✓ que ven los compradores.
              {data.hasDni && data.hasPayout && <span className="block mt-1 text-sky-700 dark:text-sky-300">Ya tenés todo cargado: queda en revisión.</span>}
            </div>
          )}
        </div>
      )}

      {/* DNI */}
      <div className="mb-6">
        <span className={label}>
          DNI <span className="text-subtle font-normal text-xs">(Se pide para participar. No se muestra a nadie.)</span>
        </span>
        {data.dni ? (
          <p className="text-fg text-sm">
            {data.dni} · <span className="text-subtle">Para cambiarlo, escribinos desde Ayuda.</span>
          </p>
        ) : (
          <div className="flex gap-3">
            <input
              className={input}
              inputMode="numeric"
              placeholder="Ej. 30123456"
              value={dni}
              onChange={(e) => setDni(e.target.value)}
              aria-label="DNI"
            />
            <button
              onClick={() => save({ dni })}
              disabled={saving || !dni.trim()}
              className="shrink-0 px-5 py-2.5 rounded-lg bg-gradient-to-r from-orange-500 to-purple-600 hover:brightness-110 text-white font-semibold shadow-lg shadow-orange-500/20 disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed transition"
            >
              Guardar
            </button>
          </div>
        )}
      </div>

      {/* Cobro */}
      <div>
        <div className="text-sm font-semibold text-fg mb-3">Cuenta para cobrar (CBU, CVU o alias)</div>
        {data.payoutAccount && !editingPayout ? (
          <p className="text-fg text-sm">
            {data.payoutAccountType} {data.payoutAccountType === "ALIAS" ? data.payoutAccount : mask(data.payoutAccount)} · titular{" "}
            {data.payoutHolder}
            <button onClick={() => setEditingPayout(true)} className="ml-3 text-orange-600 dark:text-orange-400 hover:text-orange-800 dark:hover:text-orange-300 font-medium">
              Cambiar
            </button>
          </p>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block">
                <span className={label}>CBU / CVU o Alias</span>
                <input
                  className={input}
                  placeholder="CBU/CVU (22 números) o alias"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                />
              </label>
              <label className="block">
                <span className={label}>Nombre del titular</span>
                <input
                  className={input}
                  placeholder="Nombre completo del titular de la cuenta"
                  value={holder}
                  onChange={(e) => setHolder(e.target.value)}
                />
              </label>
            </div>
            <button
              onClick={() => save({ payoutAccount: account, payoutHolder: holder })}
              disabled={saving || !account.trim() || !holder.trim()}
              className="mt-4 px-5 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold shadow-lg shadow-orange-500/20 disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed transition"
            >
              Guardar datos de cobro
            </button>
          </>
        )}
        <p className="text-subtle text-xs mt-3">
          Obligatoria para organizar sorteos o vender contenido. Ahí recibís lo recaudado y las comisiones de referidos.
        </p>
      </div>

      {msg && <p className={`text-sm mt-4 ${msg.ok ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </section>
  );
}

"use client";
// /admin/codigos → códigos amigo (solo superadmin)
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";

const money = (n) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n || 0);

export default function CodigosPage() {
  const { data: session, status } = useSession();
  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const [items, setItems] = useState([]);
  const [ticketPrice, setTicketPrice] = useState(10000);
  const [form, setForm] = useState({ code: "LANZAMIENTO", description: "Lanzamiento: todo el ticket al premio", potPerTicket: "", maxUses: "50", maxPerUser: "1", expiresAt: "" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/promo-codes", { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) {
      setItems(j.items || []);
      setTicketPrice(j.ticketPrice || 10000);
      setForm((f) => (f.potPerTicket ? f : { ...f, potPerTicket: String(j.ticketPrice || 10000) }));
    }
  }, []);

  useEffect(() => {
    if (isSuper) load();
  }, [isSuper, load]);

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/promo-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo crear");
      setMsg({ ok: true, text: `Código ${j.item.code} creado.` });
      load();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(it) {
    await fetch(`/api/admin/promo-codes/${it.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !it.active }),
    });
    load();
  }

  if (status === "loading") return <div className="min-h-screen pt-24 text-center text-white/70">Cargando…</div>;
  if (!isSuper) return <div className="min-h-screen pt-24 text-center text-white/70">Solo el superadmin puede ver esto.</div>;

  const pot = parseInt(form.potPerTicket || "0", 10) || 0;
  const pct = ticketPrice ? Math.round((pot / ticketPrice) * 100) : 0;
  const input = "w-full rounded-lg bg-white/10 border border-white/20 px-3 py-2 text-white";

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-gray-900 to-zinc-900 pt-24 pb-16 text-white">
      <div className="max-w-3xl mx-auto px-4 space-y-8">
        <div>
          <h1 className="text-3xl font-bold">🎟 Códigos amigo</h1>
          <p className="text-white/70 text-sm mt-1">
            El organizador lo escribe al crear el sorteo. Cambia cuánto de cada ticket va al premio en ese sorteo.
          </p>
        </div>

        <form onSubmit={create} className="rounded-2xl border border-white/10 bg-white/5 p-5 grid sm:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-sm">Código</span>
            <input className={input} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Al premio por ticket (de {money(ticketPrice)})</span>
            <input className={input} inputMode="numeric" value={form.potPerTicket} onChange={(e) => setForm({ ...form, potPerTicket: e.target.value.replace(/\D/g, "") })} />
            <span className="text-xs text-amber-200">{pct}% del ticket va al premio · Riftea se queda {money(ticketPrice - pot)}</span>
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-sm">Descripción (la ve el organizador)</span>
            <input className={input} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Usos totales (vacío = sin límite)</span>
            <input className={input} inputMode="numeric" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value.replace(/\D/g, "") })} />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Usos por organizador (0 = sin límite)</span>
            <input className={input} inputMode="numeric" value={form.maxPerUser} onChange={(e) => setForm({ ...form, maxPerUser: e.target.value.replace(/\D/g, "") })} />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Vence (opcional)</span>
            <input type="date" className={input} value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
          </label>
          <div className="flex items-end">
            <button disabled={busy} className="w-full rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 font-bold disabled:opacity-50">
              {busy ? "Creando…" : "Crear código"}
            </button>
          </div>
          {msg && <p className={`sm:col-span-2 text-sm ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}
        </form>

        <div className="space-y-2">
          {items.length === 0 && <p className="text-white/60">Todavía no hay códigos.</p>}
          {items.map((it) => (
            <div key={it.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
              <code className="rounded bg-white/10 px-2 py-1 font-bold">{it.code}</code>
              <span className="text-sm">{Math.round((it.potPerTicket / ticketPrice) * 100)}% al premio</span>
              <span className="text-sm text-white/60">
                {it.uses}{it.maxUses ? `/${it.maxUses}` : ""} usos
                {it.expiresAt ? ` · vence ${new Date(it.expiresAt).toLocaleDateString("es-AR")}` : ""}
              </span>
              <button
                onClick={() => toggle(it)}
                className={`ml-auto rounded-lg px-3 py-1.5 text-sm font-semibold ${it.active ? "bg-emerald-600" : "bg-white/10"}`}
              >
                {it.active ? "Activo" : "Pausado"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

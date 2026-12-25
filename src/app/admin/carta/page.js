"use client";
// /admin/carta → dejarle un regalo de Papá Noel (HTML + plata) a un usuario y ver a quién transferirle (superadmin)
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import AvisarCelu from "@/components/carta/AvisarCelu";
import { formatARS } from "@/lib/commerce";
import { uploadPrivateFile } from "@/lib/upload-client";

const WHO = { mama: "mamá", papa: "papá" };

export default function AdminCartaPage() {
  const { data: session, status } = useSession();
  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const [items, setItems] = useState([]);
  const [f, setF] = useState({ email: "", name: "", amount: "100000" });
  const [file, setFile] = useState(null);
  const [pct, setPct] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/admin/carta", { cache: "no-store" }).then((r) => r.json()).then((j) => setItems(j.items || [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (isSuper) load();
  }, [isSuper, load]);

  async function call(method, makeBody, okText) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/admin/carta", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(await makeBody()) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error || "No se pudo. Probá de nuevo.");
      setMsg({ ok: true, text: okText });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
    setPct(null);
    setBusy(false);
    load();
  }

  if (status === "loading") return <div className="min-h-screen bg-app" />;
  if (!isSuper) return <div className="min-h-screen bg-app p-10 text-center text-fg">Solo para el superadmin.</div>;

  const input = "w-full rounded-xl border border-line bg-card px-3 py-2.5 text-fg";
  return (
    <div className="min-h-screen bg-app px-4 py-8 text-fg">
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-3xl font-black">🎁 Gift Card</h1>
        <form
          className="space-y-4 rounded-2xl border border-line bg-card p-5"
          onSubmit={(e) => {
            e.preventDefault();
            call("POST", async () => ({ ...f, file: await uploadPrivateFile(file, { onProgress: setPct }) }), "¡Listo! Ya le aparece en Riftea.");
          }}
        >
          <label className="block space-y-1"><span className="font-semibold">Mail con el que entra a Riftea</span><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={input} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1"><span className="font-semibold">Nombre en el aviso</span><input required maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={input} /></label>
            <label className="block space-y-1"><span className="font-semibold">Regalo en pesos</span><input required inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, "") })} className={input} /></label>
          </div>
          <label className="block space-y-1"><span className="font-semibold">Archivo HTML (hasta 15 MB)</span><input type="file" required accept=".html,text/html" className={input} onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
          <button disabled={busy || !file} className="w-full rounded-xl bg-orange-500 py-3 text-lg font-black text-white disabled:opacity-50">
            {busy ? (pct !== null && pct < 1 ? `Subiendo ${Math.round(pct * 100)}%…` : "Enviando…") : "🎁 Dejarle el regalo"}
          </button>
        </form>
        {msg && <p role="status" className={`rounded-xl p-3 font-semibold ${msg.ok ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-red-500/15 text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
        {items.map((c) => (
          <div key={c.userId} className="space-y-3 rounded-2xl border border-line bg-card p-5">
            <div className="font-bold">{c.name} · {formatARS(c.amountCents)}</div>
            <div className="text-sm text-muted">{c.email}</div>
            <p>{c.paidAt ? `✅ Enviado a ${WHO[c.to]}` : c.to ? `👉 Eligió a su ${WHO[c.to]}: transferile y marcalo` : c.openedAt ? "Ya lo abrió. Falta que elija mamá o papá." : "Todavía no lo abrió."}</p>
            {!c.openedAt && <AvisarCelu userId={c.userId} devices={c.devices} onOpened={load} />}
            <div className="flex gap-3">
              {c.to && !c.paidAt && <button disabled={busy} onClick={() => call("PATCH", () => ({ userId: c.userId }), "Listo: le avisamos que ya llegó.")} className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">Ya transferí</button>}
              <button disabled={busy} onClick={() => call("DELETE", () => ({ userId: c.userId }), "Regalo borrado.")} className="rounded-xl border border-line px-4 py-2 font-semibold">Borrar regalo</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

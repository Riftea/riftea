"use client";
// Verificación de organizadores y vendedores (solo SUPERADMIN)
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";

const FILTERS = [
  { v: "pendientes", label: "Sin verificar" },
  { v: "verificados", label: "Verificados" },
  { v: "todos", label: "Todos" },
];

function Check({ ok, children }) {
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
      {ok ? "✓" : "✗"} {children}
    </span>
  );
}

export default function VerificacionesPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const isSuper = String(session?.user?.role || "").toUpperCase() === "SUPERADMIN";
  const [filter, setFilter] = useState("pendientes");
  const [items, setItems] = useState([]);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (status === "unauthenticated" || (status === "authenticated" && !isSuper)) router.replace("/admin");
  }, [status, isSuper, router]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/admin/verifications?filter=${filter}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo cargar");
      setItems(j.items || []);
      setPending(j.pending || 0);
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (isSuper) load();
  }, [isSuper, load]);

  async function setVerified(u, verified) {
    if (!verified && !window.confirm(`¿Quitarle el verificado a ${u.publicName}?`)) return;
    setBusyId(u.id);
    setMsg(null);
    try {
      const r = await fetch("/api/admin/verifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: u.id, verified }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo guardar");
      setMsg({ type: "ok", text: verified ? `${u.publicName} quedó verificado.` : `Le quitaste el verificado a ${u.publicName}.` });
      await load();
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  if (!isSuper) return <div className="min-h-screen pt-24 text-center text-muted">Cargando…</div>;

  return (
    <div className="min-h-screen bg-app app-glow">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <Link href="/admin" className="text-sm text-muted hover:text-fg">← Panel de Admin</Link>
        <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-fg flex items-center gap-2">
          Verificar organizadores y vendedores <VerifiedBadge compact className="h-6 w-6 text-sm" />
        </h1>
        <p className="mt-1 text-sm text-muted">
          El ✓ lo ven los compradores en los sorteos y en la tienda. Para darlo, la persona tiene que tener cargados el DNI y los datos de cobro.
          Si después cambia su cuenta de cobro, pierde el ✓ y vuelve a esta lista.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.v}
              onClick={() => setFilter(f.v)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${
                filter === f.v ? "bg-fg text-app ring-fg" : "bg-card text-fg ring-line hover:bg-hover"
              }`}
            >
              {f.label}
              {f.v === "pendientes" && pending > 0 && (
                <span className="ml-1.5 rounded-full bg-orange-500 px-1.5 text-[11px] text-white">{pending}</span>
              )}
            </button>
          ))}
        </div>

        {msg && (
          <div className={`mt-4 rounded-xl p-3 text-sm ${msg.type === "error" ? "bg-red-500/15 text-red-900 dark:text-red-100" : "bg-emerald-500/15 text-emerald-900 dark:text-emerald-100"}`}>
            {msg.text}
          </div>
        )}

        <div className="mt-5 space-y-3">
          {loading ? (
            <div className="py-12 text-center text-muted">Cargando…</div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl bg-card ring-1 ring-line py-12 text-center text-muted">
              {filter === "pendientes" ? "No hay nadie esperando verificación." : "No hay usuarios en esta lista."}
            </div>
          ) : (
            items.map((u) => (
              <div key={u.id} className="rounded-2xl bg-card ring-1 ring-line p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {u.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={u.image} alt="" className="h-11 w-11 rounded-full object-cover ring-1 ring-line" />
                  ) : (
                    <span className="h-11 w-11 rounded-full bg-violet-600 text-white font-bold flex items-center justify-center">
                      {(u.publicName || "?").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-semibold text-fg">
                      <Link href={`/tienda/${u.id}`} className="truncate hover:underline">{u.publicName}</Link>
                      {u.isVerified && <VerifiedBadge compact />}
                      {!u.isActive && <span className="text-xs text-rose-700 dark:text-rose-300">(suspendido)</span>}
                    </div>
                    <div className="text-xs text-muted truncate">
                      {u.accountName} · {u.email}
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      {u.raffles} sorteo{u.raffles === 1 ? "" : "s"} · {u.products} contenido{u.products === 1 ? "" : "s"} · desde{" "}
                      {new Date(u.memberSince).toLocaleDateString("es-AR", { month: "short", year: "numeric" })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1 sm:w-56">
                  <Check ok={!!u.dni}>DNI {u.dni || "sin cargar"}</Check>
                  <Check ok={!!u.payout}>Cobro {u.payout || "sin cargar"}</Check>
                  {u.payoutHolder && <span className="text-xs text-muted pl-4">Titular: {u.payoutHolder}</span>}
                </div>

                <div className="sm:w-36">
                  {u.isVerified ? (
                    <button
                      onClick={() => setVerified(u, false)}
                      disabled={busyId === u.id}
                      className="w-full rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-line bg-card hover:bg-hover text-fg disabled:opacity-50"
                    >
                      Quitar ✓
                    </button>
                  ) : (
                    <button
                      onClick={() => setVerified(u, true)}
                      disabled={busyId === u.id || !u.ready}
                      title={u.ready ? "" : "Le falta cargar el DNI o los datos de cobro"}
                      className="w-full rounded-xl px-3 py-2 text-sm font-bold bg-sky-500 hover:bg-sky-600 text-white disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {busyId === u.id ? "Guardando…" : "✓ Verificar"}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

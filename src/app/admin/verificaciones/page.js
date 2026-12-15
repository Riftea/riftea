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
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  const [items, setItems] = useState([]);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState(null);
  const [editing, setEditing] = useState(null); // id del usuario con el formulario abierto
  const [form, setForm] = useState({ dni: "", payoutAccount: "", payoutHolder: "" });

  function openEdit(u) {
    setEditing(editing === u.id ? null : u.id);
    setForm({ dni: "", payoutAccount: "", payoutHolder: u.payoutHolder || "" });
  }

  async function saveData(u, verify) {
    setBusyId(u.id);
    setMsg(null);
    try {
      const r = await fetch("/api/admin/verifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: u.id, ...form, verify }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo guardar");
      setMsg({
        type: "ok",
        text: j.unchanged
          ? "No había cambios para guardar."
          : `Datos de ${u.publicName} guardados${j.isVerified ? " y verificado" : ""}.`,
      });
      setEditing(null);
      await load();
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    if (status === "unauthenticated" || (status === "authenticated" && !isSuper)) router.replace("/admin");
  }, [status, isSuper, router]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/admin/verifications?filter=${filter}&q=${encodeURIComponent(qDebounced)}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "No se pudo cargar");
      setItems(j.items || []);
      setPending(j.pending || 0);
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    } finally {
      setLoading(false);
    }
  }, [filter, qDebounced]);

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
          El ✓ lo ven los compradores en los sorteos y en la tienda. Para darlo hacen falta el DNI y los datos de cobro: los carga la persona en su perfil o los cargás vos con ✏️.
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

        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar cualquier usuario por nombre o email…"
          className="mt-3 w-full sm:max-w-md rounded-xl bg-card ring-1 ring-line px-4 py-2.5 text-sm text-fg"
        />
        {qDebounced && <p className="mt-1 text-xs text-subtle">Buscando entre todos los usuarios, no solo organizadores y vendedores.</p>}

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
              {qDebounced
                ? "No encontramos usuarios con esa búsqueda."
                : filter === "pendientes"
                ? "No hay nadie esperando verificación."
                : "No hay usuarios en esta lista."}
            </div>
          ) : (
            items.map((u) => (
              <div key={u.id} className="rounded-2xl bg-card ring-1 ring-line p-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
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

                <div className="sm:w-36 flex flex-col gap-2">
                  <button
                    onClick={() => openEdit(u)}
                    className="w-full rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-line bg-card hover:bg-hover text-fg"
                  >
                    {editing === u.id ? "Cerrar" : "✏️ Cargar datos"}
                  </button>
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

              {editing === u.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveData(u, false);
                  }}
                  className="mt-4 border-t border-line pt-4 grid gap-3 sm:grid-cols-3"
                >
                  <label className="text-xs text-muted">
                    DNI {u.dni ? `(actual ${u.dni})` : "(sin cargar)"}
                    <input
                      value={form.dni}
                      onChange={(e) => setForm((f) => ({ ...f, dni: e.target.value }))}
                      inputMode="numeric"
                      placeholder={u.dni ? "Dejar vacío para no cambiar" : "Ej. 30123456"}
                      className="mt-1 w-full rounded-lg bg-app ring-1 ring-line px-3 py-2 text-sm text-fg"
                    />
                  </label>
                  <label className="text-xs text-muted">
                    CBU / CVU / alias {u.payout ? `(actual ${u.payout})` : "(sin cargar)"}
                    <input
                      value={form.payoutAccount}
                      onChange={(e) => setForm((f) => ({ ...f, payoutAccount: e.target.value }))}
                      placeholder={u.payout ? "Dejar vacío para no cambiar" : "22 números o alias"}
                      className="mt-1 w-full rounded-lg bg-app ring-1 ring-line px-3 py-2 text-sm text-fg"
                    />
                  </label>
                  <label className="text-xs text-muted">
                    Titular de la cuenta
                    <input
                      value={form.payoutHolder}
                      onChange={(e) => setForm((f) => ({ ...f, payoutHolder: e.target.value }))}
                      placeholder="Nombre y apellido"
                      className="mt-1 w-full rounded-lg bg-app ring-1 ring-line px-3 py-2 text-sm text-fg"
                    />
                  </label>
                  <div className="sm:col-span-3 flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={busyId === u.id}
                      className="rounded-xl px-4 py-2 text-sm font-semibold ring-1 ring-line bg-card hover:bg-hover text-fg disabled:opacity-50"
                    >
                      Guardar datos
                    </button>
                    {!u.isVerified && (
                      <button
                        type="button"
                        onClick={() => saveData(u, true)}
                        disabled={busyId === u.id}
                        className="rounded-xl px-4 py-2 text-sm font-bold bg-sky-500 hover:bg-sky-600 text-white disabled:opacity-50"
                      >
                        Guardar y verificar ✓
                      </button>
                    )}
                    <span className="text-xs text-subtle">
                      Al usuario le llega un aviso. Si cambia la cuenta, los retiros quedan pausados 72 h.
                    </span>
                  </div>
                </form>
              )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

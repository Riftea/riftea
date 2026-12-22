"use client";
// Orden del marketplace (solo superadmin): fijar contenidos arriba de todo y ordenar el resto.
// Lo nuevo que se publique después aparece debajo de los fijados, hasta que lo ordenes.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { typeInfo } from "@/lib/product-catalog";
import SortableGrid from "@/components/ui/SortableGrid";

const money = (c) => `$${Math.round((Number(c) || 0) / 100).toLocaleString("es-AR")}`;

function move(list, from, to) {
  if (to < 0 || to >= list.length || from === to) return list;
  const a = [...list];
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x);
  return a;
}

export default function OrdenMarketplacePage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [pinned, setPinned] = useState(null); // productos fijados, en orden
  const [rest, setRest] = useState(null); // el resto, en orden
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/marketplace-order", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    const items = j.ok ? j.items : [];
    setPinned(items.filter((x) => x.pinned));
    setRest(items.filter((x) => !x.pinned));
    setDirty(false);
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") {
      router.replace("/admin");
      return;
    }
    load();
  }, [status, session?.user?.role, router, load]);

  const change = (fn) => {
    fn();
    setDirty(true);
    setMsg("");
  };

  const pin = (p) =>
    change(() => {
      setRest((r) => r.filter((x) => x.id !== p.id));
      setPinned((l) => [...l, { ...p, pinned: true }]);
    });
  const unpin = (p) =>
    change(() => {
      setPinned((l) => l.filter((x) => x.id !== p.id));
      setRest((r) => [{ ...p, pinned: false }, ...r]);
    });

  async function save() {
    setBusy(true);
    const r = await fetch("/api/admin/marketplace-order", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: pinned.map((x) => x.id), order: rest.map((x) => x.id) }),
    });
    setBusy(false);
    if (r.ok) {
      setDirty(false);
      setMsg("✓ Guardado. Ya se ve así en el marketplace.");
    } else setMsg("No se pudo guardar.");
  }

  const total = useMemo(() => (pinned?.length || 0) + (rest?.length || 0), [pinned, rest]);

  const Row = ({ p, i, list, setList, isPinned }) => (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-card p-2">
      <span className="w-6 shrink-0 text-center text-xs font-bold text-muted">{i + 1}</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.coverUrl ? <img src={p.coverUrl} alt="" className="h-14 w-11 shrink-0 rounded-md object-cover" /> : <div className="h-14 w-11 shrink-0 rounded-md bg-hover" />}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{p.title}</div>
        <div className="text-xs text-muted">
          {typeInfo(p.type).icon} {typeInfo(p.type).short || "Contenido"} · {money(p.priceCents)}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button onClick={() => change(() => setList((l) => move(l, i, 0)))} disabled={i === 0} title="Primero" className="h-8 w-8 rounded-lg bg-hover text-sm disabled:opacity-30">⤒</button>
        <button onClick={() => change(() => setList((l) => move(l, i, i - 1)))} disabled={i === 0} title="Subir" className="h-8 w-8 rounded-lg bg-hover text-sm disabled:opacity-30">▲</button>
        <button onClick={() => change(() => setList((l) => move(l, i, i + 1)))} disabled={i === list.length - 1} title="Bajar" className="h-8 w-8 rounded-lg bg-hover text-sm disabled:opacity-30">▼</button>
        <button
          onClick={() => (isPinned ? unpin(p) : pin(p))}
          title={isPinned ? "Desfijar" : "Fijar arriba"}
          className={`h-8 rounded-lg px-2 text-sm font-semibold ${isPinned ? "bg-orange-500 text-white" : "bg-hover"}`}
        >
          📌
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-2xl px-4 py-8 pb-28 space-y-5">
        <div>
          <Link href="/admin" className="text-sm text-muted hover:underline">← Panel</Link>
          <h1 className="mt-2 text-3xl font-extrabold">Orden del marketplace</h1>
          <p className="text-sm text-muted">
            ✋ Mantené apretado un contenido y arrastralo para ordenarlo. 📌 Los fijados van siempre primero. Lo que se publique nuevo aparece debajo de los fijados hasta que lo ordenes.
            Este orden se usa en “Destacados” (el orden por defecto) y en el inicio.
          </p>
        </div>

        {!pinned && <p className="text-muted">Cargando…</p>}

        {pinned && (
          <>
            <section className="space-y-2">
              <h2 className="font-bold">📌 Fijados ({pinned.length})</h2>
              {pinned.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line p-3 text-sm text-muted">Ninguno. Tocá 📌 en un contenido para fijarlo arriba.</p>
              ) : (
                <SortableGrid
                  className="space-y-2"
                  items={pinned.map((p, i) => ({ id: p.id, node: <Row p={p} i={i} list={pinned} setList={setPinned} isPinned /> }))}
                  onReorder={(ids) => change(() => setPinned((l) => ids.map((id) => l.find((x) => x.id === id)).filter(Boolean)))}
                />
              )}
            </section>

            <section className="space-y-2">
              <h2 className="font-bold">El resto ({rest.length})</h2>
              <SortableGrid
                className="space-y-2"
                items={rest.map((p, i) => ({ id: p.id, node: <Row p={p} i={i} list={rest} setList={setRest} isPinned={false} /> }))}
                onReorder={(ids) => change(() => setRest((l) => ids.map((id) => l.find((x) => x.id === id)).filter(Boolean)))}
              />
            </section>
            {total === 0 && <p className="text-muted">No hay contenidos publicados.</p>}
          </>
        )}
      </div>

      {pinned && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-elev/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
            <span className="flex-1 text-sm text-muted">{msg || (dirty ? "Tenés cambios sin guardar" : "Sin cambios")}</span>
            {dirty && (
              <button onClick={load} disabled={busy} className="rounded-xl px-3 py-2 text-sm text-muted hover:text-fg">
                Deshacer
              </button>
            )}
            <button onClick={save} disabled={!dirty || busy} className="rounded-xl bg-orange-500 px-5 py-2.5 font-bold text-white disabled:opacity-50">
              {busy ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { typeInfo, AGE_OPTIONS, categoriesFor, categoryFieldLabel } from "@/lib/product-catalog";

// Si ya tenés formatARS en "@/lib/commerce", descomentá la import y borra la función local.
// import { formatARS } from "@/lib/commerce";
function formatARS(cents = 0) {
  try {
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format((cents || 0) / 100);
  } catch {
    return `$ ${(cents || 0) / 100}`;
  }
}

export default function AdminProductsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

  async function load(page = 1) {
    try {
      setLoading(true);
      setError("");
      const url = new URL("/api/products", window.location.origin);
      url.searchParams.set("page", String(page));
      url.searchParams.set("limit", "20");
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "No se pudo cargar");
      setItems(Array.isArray(data.items) ? data.items : []);
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
    } catch (e) {
      setError(e?.message || "Error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(1);
  }, []);

  // Guardar edad / tipo al toque, sin entrar a editar
  const [saving, setSaving] = useState({});
  const [rowMsg, setRowMsg] = useState({});
  async function saveField(it, field, value) {
    setSaving((s) => ({ ...s, [it.id]: true }));
    setRowMsg((m) => ({ ...m, [it.id]: "" }));
    const prev = it[field];
    setItems((list) => list.map((x) => (x.id === it.id ? { ...x, [field]: value } : x)));
    try {
      const res = await fetch(`/api/products/${it.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo guardar");
      setRowMsg((m) => ({ ...m, [it.id]: j?.product?.listingStatus === "PENDING" ? "✓ Guardado (vuelve a revisión)" : "✓ Guardado" }));
    } catch (e) {
      setItems((list) => list.map((x) => (x.id === it.id ? { ...x, [field]: prev } : x)));
      setRowMsg((m) => ({ ...m, [it.id]: `⚠ ${e.message}` }));
    } finally {
      setSaving((s) => ({ ...s, [it.id]: false }));
    }
  }
  const missing = items.filter((it) => !it.ageRange || !categoriesFor(it.type).some((c) => c.value === it.category)).length;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="max-w-5xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h1 className="text-2xl font-extrabold">Mis productos</h1>
          <div className="flex gap-2">
            <Link
              href="/marketplace"
              className="px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-900 dark:text-emerald-100 transition-colors"
            >
              🌐 Marketplace
            </Link>
            <Link
              href="/ventas/publicar"
              className="px-3 py-2 rounded-lg bg-hover hover:bg-hover"
            >
              + Nuevo producto
            </Link>
          </div>
        </div>

        {missing > 0 && (
          <div className="rounded-xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
            ⚠ <b>{missing}</b> {missing === 1 ? "producto no tiene" : "productos no tienen"} edad o tipo. Elegilos acá abajo: se guarda solo.
          </div>
        )}

        {/* Contenido */}
        {loading ? (
          <p className="opacity-80">Cargando…</p>
        ) : error ? (
          <p className="text-red-700 dark:text-red-300">{error}</p>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-line p-6 bg-card">
            <p className="mb-3">No tenés productos aún.</p>
            <Link href="/ventas/publicar" className="inline-block px-3 py-2 rounded-lg bg-hover hover:bg-hover">
              Crear el primero →
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-line bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-hover">
                <tr>
                  <th className="text-left px-3 py-2">Título</th>
                  <th className="text-left px-3 py-2">Tipo</th>
                  <th className="text-left px-3 py-2">Edad</th>
                  <th className="text-left px-3 py-2">Categoría / tipo</th>
                  <th className="text-left px-3 py-2">Precio</th>
                  <th className="text-left px-3 py-2">Estado</th>
                  <th className="text-right px-3 py-2">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id} className="border-t border-line">
                    <td className="px-3 py-2 font-medium">{it.title}</td>
                    <td className="px-3 py-2">{typeInfo(it.type).label}</td>
                    <td className="px-3 py-2">
                      <select
                        value={it.ageRange || ""}
                        disabled={saving[it.id]}
                        onChange={(e) => e.target.value && saveField(it, "ageRange", e.target.value)}
                        className={`w-full min-w-[7rem] rounded-lg border bg-card px-2 py-1.5 text-sm text-fg ${it.ageRange ? "border-line" : "border-amber-400 ring-1 ring-amber-400"}`}
                      >
                        <option value="">Elegí…</option>
                        {AGE_OPTIONS.map((a) => (
                          <option key={a.value} value={a.value}>{a.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      {(() => {
                        const opts = categoriesFor(it.type);
                        const ok = opts.some((c) => c.value === it.category);
                        return (
                          <select
                            value={ok ? it.category : ""}
                            disabled={saving[it.id]}
                            onChange={(e) => e.target.value && saveField(it, "category", e.target.value)}
                            title={categoryFieldLabel(it.type)}
                            className={`w-full min-w-[9rem] rounded-lg border bg-card px-2 py-1.5 text-sm text-fg ${ok ? "border-line" : "border-amber-400 ring-1 ring-amber-400"}`}
                          >
                            <option value="">{categoryFieldLabel(it.type)}…</option>
                            {opts.map((c) => (
                              <option key={c.value} value={c.value}>{c.label}</option>
                            ))}
                          </select>
                        );
                      })()}
                      {rowMsg[it.id] && <div className="mt-1 text-[11px] text-muted">{rowMsg[it.id]}</div>}
                    </td>
                    <td className="px-3 py-2 font-mono">{formatARS(it.priceCents)}</td>
                    <td className="px-3 py-2">{it.isActive ? "Publicado" : "Borrador"}</td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex gap-2">
                        <Link
                          href={`/marketplace/${it.id}`}
                          className="px-2 py-1 rounded bg-hover hover:bg-hover"
                        >
                          Ver
                        </Link>
                        <Link
                          href={`/ventas/publicar?id=${it.id}`}
                          className="px-2 py-1 rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-900 dark:text-blue-100"
                        >
                          Editar
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginación */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              disabled={pagination.page <= 1}
              onClick={() => load(pagination.page - 1)}
              className="px-3 py-1.5 rounded-lg bg-hover hover:bg-hover disabled:opacity-40"
            >
              ← Anterior
            </button>
            <span className="opacity-80">
              {pagination.page} / {pagination.totalPages}
            </span>
            <button
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => load(pagination.page + 1)}
              className="px-3 py-1.5 rounded-lg bg-hover hover:bg-hover disabled:opacity-40"
            >
              Siguiente →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

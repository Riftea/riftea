// src/app/ventas/publicar/page.js
// Publicar contenido digital: tipo, categoría, tapa, archivo y precio.
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import ProductCover from "@/components/products/ProductCover";
import { PRODUCT_TYPES, CATEGORIES, AGE_RANGES } from "@/lib/product-catalog";

const onlyDigits = (s = "") => String(s).replace(/[^\d]/g, "");
const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const FILE_ACCEPT = ".pdf,.epub,.zip,.html,.mp3,.wav,.mp4,.png,.jpg,.jpeg,.webp,.pptx,.docx,.xlsx";
const MAX_FILE_MB = 50;

export default function PublicarProductoPage() {
  return (
    <Suspense fallback={<div className="min-h-screen pt-24 text-center text-white/70">Cargando…</div>}>
      <PublicarProductoForm />
    </Suspense>
  );
}

function PublicarProductoForm() {
  const router = useRouter();
  const editId = useSearchParams().get("id");
  const { data: session, status } = useSession();
  const { ticketPrice } = useRaffleConfig();

  const [type, setType] = useState("PDF_COURSE");
  const [category, setCategory] = useState("");
  const [ageRange, setAgeRange] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priceARS, setPriceARS] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [filePath, setFilePath] = useState("");
  const [fileName, setFileName] = useState("");
  const [bonusFilePath, setBonusFilePath] = useState("");
  const [busy, setBusy] = useState({ cover: false, file: false, bonus: false, save: false });
  const [msg, setMsg] = useState(null); // { type, text }
  const [needsPayout, setNeedsPayout] = useState(false);

  const role = String(session?.user?.role || "").toUpperCase();
  const isAdmin = role === "ADMIN" || role === "SUPERADMIN";

  // Para vender hace falta cuenta de cobro (salvo admins)
  useEffect(() => {
    if (status !== "authenticated" || isAdmin) return;
    fetch("/api/users/me/identity", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setNeedsPayout(j?.ok && !j.hasPayout))
      .catch(() => {});
  }, [status, isAdmin]);

  // Modo edición: /ventas/publicar?id=...
  const [loadedEdit, setLoadedEdit] = useState(!editId);
  useEffect(() => {
    if (!editId || status !== "authenticated") return;
    (async () => {
      try {
        const res = await fetch(`/api/products/${editId}`, { cache: "no-store" });
        const p = await res.json();
        if (!res.ok) throw new Error(p?.error || "No se pudo cargar el producto");
        if (!("filePath" in p)) throw new Error("Solo el autor puede editar este producto.");
        setType(String(p.type || "FILE").toUpperCase() === "COURSE" ? "PDF_COURSE" : String(p.type || "FILE").toUpperCase());
        setCategory(p.category || "");
        setAgeRange(p.ageRange || "");
        setTitle(p.title || "");
        setDescription(p.description || "");
        setPriceARS(String(Math.round((p.priceCents || 0) / 100)));
        setCoverUrl(p.coverUrl || "");
        setFilePath(p.filePath || "");
        setFileName(p.filePath ? "Archivo actual (subí otro para reemplazarlo)" : "");
        setBonusFilePath(p.bonusFilePath || "");
      } catch (e) {
        setMsg({ type: "error", text: e.message });
      } finally {
        setLoadedEdit(true);
      }
    })();
  }, [editId, status]);

  // Infantil → sugerir categoría
  useEffect(() => {
    if (type === "KIDS_BOOK" && !category) setCategory("infantil");
  }, [type, category]);

  const precio = useMemo(() => parseInt(onlyDigits(priceARS) || "0", 10) || 0, [priceARS]);
  const tickets = ticketPrice ? Math.floor(precio / ticketPrice) : 0;
  const belowMin = ticketPrice && precio > 0 && precio < ticketPrice;

  async function uploadCover(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy((b) => ({ ...b, cover: true }));
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo subir la tapa");
      setCoverUrl(j.url);
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    } finally {
      setBusy((b) => ({ ...b, cover: false }));
    }
  }

  async function uploadPrivate(e, which) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > MAX_FILE_MB * 1024 * 1024) {
      setMsg({ type: "error", text: `El archivo supera ${MAX_FILE_MB} MB.` });
      return;
    }
    setBusy((b) => ({ ...b, [which]: true }));
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("prefix", which === "bonus" ? "bonus" : "products");
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "No se pudo subir el archivo");
      if (which === "bonus") setBonusFilePath(j.path);
      else {
        setFilePath(j.path);
        setFileName(f.name);
      }
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    } finally {
      setBusy((b) => ({ ...b, [which]: false }));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setMsg(null);
    if (!title.trim()) return setMsg({ type: "error", text: "Poné un título." });
    if (!category) return setMsg({ type: "error", text: "Elegí una categoría." });
    if (!filePath) return setMsg({ type: "error", text: "Subí el archivo que va a recibir el comprador." });
    if (!precio || belowMin) {
      return setMsg({ type: "error", text: `El precio mínimo es ${money.format(ticketPrice || 0)}.` });
    }
    setBusy((b) => ({ ...b, save: true }));
    try {
      const res = await fetch(editId ? `/api/products/${editId}` : "/api/products", {
        method: editId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          category,
          ageRange: category === "infantil" && ageRange ? ageRange : null,
          title: title.trim(),
          description: description.trim(),
          priceCents: precio * 100,
          currency: "ARS",
          coverUrl: coverUrl || null,
          filePath,
          bonusFilePath: bonusFilePath || null,
          isActive: true,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (j?.code === "PAYOUT_REQUIRED") setNeedsPayout(true);
        throw new Error(j?.error || "No se pudo publicar");
      }
      router.push(`/marketplace/${editId || j.id}`);
    } catch (err) {
      setMsg({ type: "error", text: err.message });
      setBusy((b) => ({ ...b, save: false }));
    }
  }

  if (status === "loading" || !loadedEdit) return <div className="min-h-screen pt-24 text-center text-white/70">Cargando…</div>;
  if (status !== "authenticated") {
    return (
      <div className="min-h-screen pt-24 text-center text-white space-y-4">
        <p>Para publicar contenido tenés que entrar.</p>
        <button onClick={() => signIn("google", { callbackUrl: "/ventas/publicar" })} className="px-5 py-2 rounded-xl bg-emerald-600 font-semibold">
          Entrar con Google
        </button>
      </div>
    );
  }

  const preview = { title: title || "Tu título", type, coverUrl, category };
  const inputCls = "w-full rounded-xl bg-white/10 border border-white/20 px-4 py-2.5 text-white placeholder-white/40";

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 pt-24 pb-16 text-white">
      <div className="max-w-5xl mx-auto px-4">
        <h1 className="text-3xl font-extrabold mb-1">{editId ? "Editar contenido" : "Publicar contenido digital"}</h1>
        <p className="text-white/70 mb-6">Cada compra le regala tickets al comprador para participar en sorteos.</p>

        {needsPayout && (
          <div className="mb-6 rounded-xl border border-amber-300/50 bg-amber-400/15 p-4 text-amber-100 text-sm">
            Para vender necesitás cargar dónde cobrar (CBU/CVU o alias).{" "}
            <Link href="/perfil" className="underline font-semibold">Ir a Mi Perfil → Datos de cobro</Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid md:grid-cols-[1fr_240px] gap-8">
          <div className="space-y-5">
            {/* Tipo */}
            <div>
              <label className="block text-sm font-semibold mb-2">¿Qué vas a vender?</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PRODUCT_TYPES.map((t) => (
                  <button
                    type="button"
                    key={t.value}
                    onClick={() => setType(t.value)}
                    className={`rounded-xl border px-3 py-2 text-left text-sm transition ${
                      type === t.value ? "border-emerald-400 bg-emerald-500/20" : "border-white/15 bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <div className="text-lg">{t.icon}</div>
                    <div className="leading-tight">{t.label}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Categoría + edad */}
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-sm font-semibold mb-2">Categoría</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                  <option value="" className="text-black">Elegí una…</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value} className="text-black">{c.label}</option>
                  ))}
                </select>
              </label>
              {category === "infantil" && (
                <label className="block">
                  <span className="block text-sm font-semibold mb-2">Edad recomendada</span>
                  <select value={ageRange} onChange={(e) => setAgeRange(e.target.value)} className={inputCls}>
                    <option value="" className="text-black">Todas</option>
                    {AGE_RANGES.map((a) => (
                      <option key={a} value={a} className="text-black">{a} años</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="block">
              <span className="block text-sm font-semibold mb-2">Título</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="Ej. Cuaderno de actividades: los animales" className={inputCls} />
            </label>

            <label className="block">
              <span className="block text-sm font-semibold mb-2">Descripción</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={4000} placeholder="Qué incluye, cuántas páginas, para quién es…" className={inputCls} />
            </label>

            <label className="block">
              <span className="block text-sm font-semibold mb-2">Precio (ARS)</span>
              <input inputMode="numeric" value={priceARS} onChange={(e) => setPriceARS(onlyDigits(e.target.value))} placeholder={ticketPrice ? String(ticketPrice) : "10000"} className={inputCls} />
              <span className={`block text-xs mt-1 ${belowMin ? "text-red-300" : "text-white/70"}`}>
                {belowMin
                  ? `El mínimo es ${money.format(ticketPrice)} (el valor de un ticket).`
                  : tickets > 0
                  ? `🎟 El comprador recibe ${tickets} ${tickets === 1 ? "ticket" : "tickets"} de regalo.`
                  : `Mínimo ${money.format(ticketPrice || 0)}. Cada ${money.format(ticketPrice || 0)} = 1 ticket de regalo.`}
              </span>
            </label>

            {/* Archivos */}
            <div className="rounded-xl border border-white/15 bg-white/5 p-4 space-y-3">
              <div>
                <span className="block text-sm font-semibold mb-1">Archivo que recibe el comprador *</span>
                <span className="block text-xs text-white/60 mb-2">PDF, ePub, ZIP, HTML interactivo, audio o video. Hasta {MAX_FILE_MB} MB. Se guarda privado.</span>
                <input type="file" accept={FILE_ACCEPT} onChange={(e) => uploadPrivate(e, "file")} disabled={busy.file} className="block w-full text-sm file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-white/15 file:text-white" />
                {busy.file && <span className="text-xs text-white/70">Subiendo…</span>}
                {filePath && !busy.file && <span className="text-xs text-emerald-300">✓ {fileName || "Archivo subido"}</span>}
              </div>
              <div>
                <span className="block text-sm font-semibold mb-1">Bonus (opcional)</span>
                <input type="file" accept={FILE_ACCEPT} onChange={(e) => uploadPrivate(e, "bonus")} disabled={busy.bonus} className="block w-full text-sm file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-white/15 file:text-white" />
                {busy.bonus && <span className="text-xs text-white/70">Subiendo…</span>}
                {bonusFilePath && !busy.bonus && <span className="text-xs text-emerald-300">✓ Bonus subido</span>}
              </div>
            </div>

            {msg && (
              <div className={`rounded-xl p-3 text-sm ${msg.type === "error" ? "bg-red-500/20 text-red-100" : "bg-emerald-500/20 text-emerald-100"}`}>
                {msg.text}
              </div>
            )}

            <button type="submit" disabled={busy.save || busy.file || busy.cover} className="w-full py-3 rounded-xl font-extrabold bg-gradient-to-r from-lime-400 to-emerald-600 text-slate-900 disabled:opacity-50">
              {busy.save ? "Guardando…" : editId ? "Guardar cambios" : "Publicar"}
            </button>
          </div>

          {/* Tapa + vista previa */}
          <div className="space-y-3">
            <span className="block text-sm font-semibold">Tapa</span>
            <ProductCover product={preview} className="w-full" />
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadCover} disabled={busy.cover} className="block w-full text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-white/15 file:text-white" />
            <p className="text-xs text-white/60">
              {busy.cover ? "Subiendo…" : "Imagen vertical, ideal 800×1200 (como un libro o afiche). Si no subís, se arma una con el título."}
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}

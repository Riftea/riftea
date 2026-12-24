// src/app/ventas/publicar/page.js
// Publicar contenido digital: tipo, categoría, tapa, archivo y precio.
"use client";

import UnlockCodeEditor from "@/components/admin/UnlockCodeEditor";
import Tikito from "@/components/tikito/Tikito";
import { titleCase } from "@/lib/title-case";
import Tip from "@/components/tikito/Tip";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import ProductCover from "@/components/products/ProductCover";
import { PRODUCT_TYPES, AGE_OPTIONS, MAX_PREVIEWS, categoriesFor, categoryFieldLabel } from "@/lib/product-catalog";
import { uploadPrivateFile, uploadPublicImage, shrinkImage } from "@/lib/upload-client";
import { MAX_SHOTS } from "@/lib/game-shots";
import { makePreview } from "@/lib/preview-image";
import ImageFramer from "@/components/ui/ImageFramer";
import { getDraft, saveDraft, deleteDraft } from "@/lib/draft-store";
import { normalizeExternalUrl, EXTERNAL_HOSTS_TEXT } from "@/lib/external-link";

const onlyDigits = (s = "") => String(s).replace(/[^\d]/g, "");
const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const FILE_ACCEPT = ".pdf,.epub,.zip,.html,.mp3,.wav,.mp4,.png,.jpg,.jpeg,.webp,.pptx,.docx,.xlsx";
// Máximo por archivo (plan gratis de Supabase: 50 MB). Se cambia con NEXT_PUBLIC_PRIVATE_MAX_MB.
const MAX_FILE_MB = Math.max(1, parseInt(process.env.NEXT_PUBLIC_PRIVATE_MAX_MB || "50", 10) || 50);
const MAX_IMAGE_MB = 25;

export default function PublicarProductoPage() {
  return (
    <Suspense fallback={<div className="min-h-screen pt-24 text-center text-muted">Cargando…</div>}>
      <PublicarProductoForm />
    </Suspense>
  );
}

function PublicarProductoForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const editId = sp.get("id");
  const tipoParam = String(sp.get("tipo") || "").toUpperCase();
  const { data: session, status } = useSession();
  const { boughtTicketPrice: ticketPrice, boughtTicketPot, sellerSharePercent } = useRaffleConfig(); // 1 ticket = 5 chances

  const [type, setType] = useState(() => (PRODUCT_TYPES.some((t) => t.value === tipoParam) ? tipoParam : "PDF_COURSE"));
  // Paso 1: elegir qué vas a publicar (salvo que ya venga elegido, se esté editando o haya borrador)
  const [typeChosen, setTypeChosen] = useState(() => !!editId || PRODUCT_TYPES.some((t) => t.value === tipoParam));
  const [autoCover, setAutoCover] = useState(null); // tapa armada sola (1ª página del PDF / 1ª imagen del pack)
  const [category, setCategory] = useState("");
  const [ageRange, setAgeRange] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priceARS, setPriceARS] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [coverFile, setCoverFile] = useState(null); // tapa nueva encuadrada (se sube al publicar)
  const [coverRemoved, setCoverRemoved] = useState(false);
  const [filePath, setFilePath] = useState("");
  const [fileName, setFileName] = useState("");
  const [bonusFilePath, setBonusFilePath] = useState("");
  // Archivos elegidos que todavía no se subieron: se suben recién al publicar (así no quedan huérfanos)
  const [pendingFile, setPendingFile] = useState(null);
  const [pendingBonus, setPendingBonus] = useState(null);
  // Cómo se entrega: archivo subido a Riftea o link externo (Mega, MediaFire, Drive…)
  const [deliveryMode, setDeliveryMode] = useState("file");
  const [externalUrl, setExternalUrl] = useState("");
  // Pack de imágenes (tipo "Fondos e imágenes")
  const [packFiles, setPackFiles] = useState([]); // [{ id, file, url, blurred }]
  const [blurAll, setBlurAll] = useState(true);
  const [previews, setPreviews] = useState([]); // guardadas: [{ url, blurred }]
  const [shots, setShots] = useState([]); // capturas del juego (urls ya subidas)
  const [shotBusy, setShotBusy] = useState(false);
  const [packStep, setPackStep] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [listingLocked, setListingLocked] = useState(false); // la moderación lo dejó sin listar
  const [busy, setBusy] = useState({ cover: false, file: false, bonus: false, save: false });
  const [msg, setMsg] = useState(null); // { type, text }
  const [needsPayout, setNeedsPayout] = useState(false);

  const role = String(session?.user?.role || "").toUpperCase();
  const isAdmin = role === "ADMIN" || role === "SUPERADMIN";

  /* ===== Borrador: lo cargado no se pierde si la página se refresca ===== */
  const draftKey = session?.user?.id && !editId ? `publicar:${session.user.id}` : null;
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [draftRestored, setDraftRestored] = useState(null); // fecha del borrador recuperado
  const [framerKey, setFramerKey] = useState(0);
  const published = useRef(false);

  // En el celular, tirar la página para abajo la refresca: en este formulario lo desactivamos
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = [html.style.overscrollBehaviorY, body.style.overscrollBehaviorY];
    html.style.overscrollBehaviorY = "contain";
    body.style.overscrollBehaviorY = "contain";
    return () => {
      html.style.overscrollBehaviorY = prev[0];
      body.style.overscrollBehaviorY = prev[1];
    };
  }, []);

  // Recuperar el borrador (solo al publicar algo nuevo)
  useEffect(() => {
    if (!draftKey || draftLoaded) return;
    let alive = true;
    getDraft(draftKey).then((d) => {
      if (!alive) return;
      if (d) {
        if (d.type) setType(d.type);
        setTypeChosen(true);
        setCategory(d.category || "");
        setAgeRange(d.ageRange || "");
        setTitle(d.title || "");
        setDescription(d.description || "");
        setPriceARS(d.priceARS || "");
        setIsPrivate(!!d.isPrivate);
        if (d.deliveryMode) setDeliveryMode(d.deliveryMode);
        if (d.externalUrl) setExternalUrl(d.externalUrl);
        if (typeof d.blurAll === "boolean") setBlurAll(d.blurAll);
        if (d.coverFile instanceof Blob) {
          setCoverFile(d.coverFile);
          setCoverUrl(URL.createObjectURL(d.coverFile));
          setFramerKey((k) => k + 1);
        }
        if (d.pendingFile instanceof Blob) {
          setPendingFile(d.pendingFile);
          setFileName(d.pendingFile.name || d.fileName || "archivo");
        }
        if (d.pendingBonus instanceof Blob) setPendingBonus(d.pendingBonus);
        if (Array.isArray(d.pack) && d.pack.length) {
          setPackFiles(
            d.pack
              .filter((x) => x?.file instanceof Blob)
              .map((x, i) => ({ id: `draft-${i}-${Math.random()}`, file: x.file, url: URL.createObjectURL(x.file), blurred: !!x.blurred }))
          );
        }
        setDraftRestored(d.savedAt || Date.now());
      }
      setDraftLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [draftKey, draftLoaded]);

  const hasContent =
    !!(title.trim() || description.trim() || priceARS || externalUrl.trim() || coverFile || pendingFile || pendingBonus || packFiles.length);

  // Guardar el borrador mientras se carga (medio segundo después del último cambio)
  useEffect(() => {
    if (!draftKey || !draftLoaded || published.current) return;
    const t = setTimeout(() => {
      if (!hasContent) return deleteDraft(draftKey);
      saveDraft(draftKey, {
        type, category, ageRange, title, description, priceARS, isPrivate, blurAll, fileName, deliveryMode, externalUrl,
        coverFile: coverFile || null,
        pendingFile: pendingFile || null,
        pendingBonus: pendingBonus || null,
        pack: packFiles.map((x) => ({ file: x.file, blurred: x.blurred })),
      });
    }, 500);
    return () => clearTimeout(t);
  }, [draftKey, draftLoaded, hasContent, type, category, ageRange, title, description, priceARS, isPrivate, blurAll, fileName, deliveryMode, externalUrl, coverFile, pendingFile, pendingBonus, packFiles]);

  // Aviso del navegador si se intenta salir con cosas cargadas sin publicar
  useEffect(() => {
    if (!hasContent) return;
    const onBefore = (e) => {
      if (published.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [hasContent]);

  function discardDraft() {
    if (draftKey) deleteDraft(draftKey);
    setTitle(""); setDescription(""); setPriceARS(""); setCategory(""); setAgeRange("");
    setCoverFile(null); setCoverUrl(""); setPendingFile(null); setFileName(""); setPendingBonus(null);
    setPackFiles([]); setIsPrivate(false); setDraftRestored(null); setFramerKey((k) => k + 1);
    setAutoCover(null);
    if (!PRODUCT_TYPES.some((t) => t.value === tipoParam)) setTypeChosen(false);
  }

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
        setExternalUrl(p.externalUrl || "");
        if (p.externalUrl && !p.filePath) setDeliveryMode("link");
        setFileName(p.filePath ? "Archivo actual (subí otro para reemplazarlo)" : "");
        setBonusFilePath(p.bonusFilePath || "");
        setPreviews(Array.isArray(p.previews) ? p.previews : []);
        setShots(Array.isArray(p.shots) ? p.shots : []);
        setIsPrivate(!!p.isPrivate);
        setListingLocked(!!p.listingLocked);
      } catch (e) {
        setMsg({ type: "error", text: e.message });
      } finally {
        setLoadedEdit(true);
      }
    })();
  }, [editId, status]);

  // PDF sin tapa → la armamos con la primera página (se puede cambiar)
  useEffect(() => {
    if (!pendingFile || coverFile || coverUrl || !/pdf$/i.test(pendingFile.type || pendingFile.name || "")) return;
    let alive = true;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker-4.10.38.min.mjs";
        const doc = await pdfjs.getDocument({ data: await pendingFile.arrayBuffer() }).promise;
        const page = await doc.getPage(1);
        const vp0 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: Math.min(3, 1200 / vp0.width) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.9));
        doc.destroy();
        if (alive && blob) {
          setAutoCover(new File([blob], "pagina-1.jpg", { type: "image/jpeg" }));
          setFramerKey((k) => k + 1);
        }
      } catch {
        /* si el PDF no se puede leer, se queda la tapa armada con el título */
      }
    })();
    return () => {
      alive = false;
    };
  }, [pendingFile, coverFile, coverUrl]);

  // Video nuevo → por defecto, link (YouTube no listado)
  useEffect(() => {
    if (editId) return;
    if (type === "VIDEO_COURSE" && !pendingFile) setDeliveryMode("link");
    else if (type !== "VIDEO_COURSE" && !externalUrl) setDeliveryMode("file");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  // Infantil → sugerir categoría
  useEffect(() => {
    if (type === "KIDS_BOOK" && !category) setCategory("infantil");
  }, [type, category]);

  const precio = useMemo(() => parseInt(onlyDigits(priceARS) || "0", 10) || 0, [priceARS]);
  // 1 chance cada $2.000 (1 ticket = 5 chances = $10.000). El precio va de a $2.000.
  const chancePrice = ticketPrice ? Math.round(ticketPrice / 5) : 0;
  const chances = chancePrice ? Math.floor(precio / chancePrice) : 0;
  const potPerChance = boughtTicketPot ? boughtTicketPot / 5 : 0;
  const belowMin = chancePrice && precio > 0 && precio < chancePrice;
  const offStep = chancePrice && precio > 0 && !belowMin && precio % chancePrice !== 0;
  const giftText = (n) => {
    const full = Math.floor(n / 5);
    const rest = n % 5;
    const parts = [];
    if (full) parts.push(`${full} ${full === 1 ? "ticket completo" : "tickets completos"}`);
    if (rest) parts.push(`un ticket con ${rest} de 5 chances`);
    return `${n} ${n === 1 ? "chance" : "chances"} (${parts.join(" + ")})`;
  };
  // "¿Cuánto querés recibir por venta?": el precio sale de eso (como el premio en los sorteos).
  // El contenido del superadmin es de Riftea: no tiene parte de vendedor.
  const sharePct = role === "SUPERADMIN" ? 0 : Number(sellerSharePercent) || 0;
  const [netInput, setNetInput] = useState(null); // lo que está escribiendo (null = se calcula del precio)
  const netFromPrice = sharePct ? Math.floor((precio * sharePct) / 100) : 0;
  function onNetChange(v) {
    const d = onlyDigits(v);
    setNetInput(d);
    const net = parseInt(d || "0", 10) || 0;
    if (!net || !sharePct) return setPriceARS("");
    // Precio redondeado para arriba de a $2.000 (una chance) y nunca menos que eso
    const step = chancePrice || 2000;
    const raw = Math.ceil((net * 100) / sharePct / step) * step;
    setPriceARS(String(Math.max(raw, step)));
  }



  function selectPrivate(e, which) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > MAX_FILE_MB * 1_000_000) {
      setMsg({ type: "error", text: `El archivo supera ${MAX_FILE_MB} MB.` });
      e.target.value = "";
      return;
    }
    setMsg(null);
    if (which === "bonus") setPendingBonus(f);
    else {
      setPendingFile(f);
      setFileName(f.name);
    }
  }

  async function uploadPending(f, which) {
    const label = which === "bonus" ? "el bonus" : "el archivo";
    return uploadPrivateFile(f, {
      prefix: which === "bonus" ? "bonus" : "products",
      onProgress: (x) => setPackStep(`Subiendo ${label}… ${Math.round(x * 100)}%`),
    });
  }


  const isPack = type === "PHOTO";

  function addPackFiles(list) {
    const imgs = Array.from(list || []).filter((f) => /^image\/(png|jpe?g|webp)$/i.test(f.type));
    if (packFiles.length + imgs.length > MAX_PREVIEWS) {
      setMsg({ type: "error", text: `Un pack puede tener hasta ${MAX_PREVIEWS} imágenes. Se agregaron las primeras.` });
    }
    const tooBig = imgs.find((f) => f.size > MAX_IMAGE_MB * 1024 * 1024);
    if (tooBig) return setMsg({ type: "error", text: `"${tooBig.name}" supera ${MAX_IMAGE_MB} MB.` });
    setPackFiles((prev) => {
      const next = [...prev];
      for (const f of imgs) {
        if (next.length >= MAX_PREVIEWS) break;
        next.push({ id: `${f.name}-${f.size}-${f.lastModified}-${Math.random()}`, file: f, url: URL.createObjectURL(f), blurred: blurAll });
      }
      return next;
    });
  }
  // Ctrl+V: en un pack, lo pegado se agrega al pack (la tapa usa su botón 📋)
  useEffect(() => {
    if (!isPack || busy.save) return;
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()).filter(Boolean);
      if (!files.length) return;
      e.preventDefault();
      addPackFiles(files.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `pegada-${Date.now()}-${i}.png`, { type: f.type })));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPack, busy.save, blurAll, packFiles.length]);

  async function pastePackFromClipboard() {
    try {
      if (!navigator.clipboard?.read) throw new Error("Usá Ctrl+V para pegar.");
      const items = await navigator.clipboard.read();
      const files = [];
      for (const it of items) {
        const t = it.types.find((x) => x.startsWith("image/"));
        if (t) files.push(new File([await it.getType(t)], `pegada-${Date.now()}-${files.length}.png`, { type: t }));
      }
      if (!files.length) throw new Error("No hay ninguna imagen copiada (clic derecho sobre una imagen → Copiar imagen).");
      addPackFiles(files);
    } catch (err) {
      setMsg({ type: "error", text: err?.name === "NotAllowedError" ? "Permití el portapapeles o usá Ctrl+V." : err.message });
    }
  }

  function removePackFile(id) {
    setPackFiles((prev) => {
      const it = prev.find((x) => x.id === id);
      if (it) URL.revokeObjectURL(it.url);
      return prev.filter((x) => x.id !== id);
    });
  }
  function toggleBlurAll(v) {
    setBlurAll(v);
    setPackFiles((prev) => prev.map((x) => ({ ...x, blurred: v })));
  }

  // Arma el pack: vistas previas públicas protegidas + zip privado con los originales
  async function buildPack() {
    const JSZip = (await import("jszip")).default;
    const out = [];
    for (let i = 0; i < packFiles.length; i++) {
      setPackStep(`Preparando vista previa ${i + 1} de ${packFiles.length}…`);
      const it = packFiles[i];
      const { blob } = await makePreview(it.file, { blurred: it.blurred });
      const url = await uploadPublicImage(blob, `vista-previa-${i + 1}.webp`);
      out.push({ url, blurred: it.blurred });
    }
    setPackStep("Armando el archivo .zip con los originales…");
    const zip = new JSZip();
    const used = new Set();
    packFiles.forEach((it, i) => {
      let name = it.file.name || `imagen-${i + 1}.jpg`;
      if (used.has(name)) name = `${i + 1}-${name}`;
      used.add(name);
      zip.file(name, it.file);
    });
    const zipBlob = await zip.generateAsync({ type: "blob", compression: "STORE" });
    const zipFile = new File([zipBlob], `${(title || "pack").trim().slice(0, 60) || "pack"}.zip`, { type: "application/zip" });
    if (zipFile.size > MAX_FILE_MB * 1_000_000) throw new Error(`El pack supera ${MAX_FILE_MB} MB. Sacá algunas imágenes.`);
    const path = await uploadPrivateFile(zipFile, {
      prefix: "products",
      onProgress: (x) => setPackStep(`Subiendo el pack… ${Math.round(x * 100)}%`),
    });
    setPackStep("");
    return { path, previews: out };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setMsg(null);
    if (!title.trim()) return setMsg({ type: "error", text: "Poné un título." });
    if (!ageRange) return setMsg({ type: "error", text: "Elegí la clasificación por edad." });
    if (!categoriesFor(type).some((c) => c.value === category))
      return setMsg({ type: "error", text: type === "GAME" ? "Elegí qué tipo de juego es." : type === "PHOTO" ? "Elegí qué tipo de imágenes son." : "Elegí una categoría." });
    const useLink = !isPack && deliveryMode === "link";
    if (useLink) {
      if (!normalizeExternalUrl(externalUrl)) {
        return setMsg({ type: "error", text: `Pegá un link https:// de ${EXTERNAL_HOSTS_TEXT}.` });
      }
    } else if (isPack ? !packFiles.length && !filePath : !filePath && !pendingFile) {
      return setMsg({ type: "error", text: isPack ? "Agregá las imágenes del pack." : "Subí el archivo que va a recibir el comprador." });
    }
    if (!precio || belowMin) {
      return setMsg({ type: "error", text: `El precio mínimo es ${money.format(chancePrice || 0)}.` });
    }
    if (offStep) {
      return setMsg({ type: "error", text: `El precio va de a ${money.format(chancePrice)}: ${money.format(chancePrice)}, ${money.format(chancePrice * 2)}, ${money.format(chancePrice * 3)}…` });
    }
    setBusy((b) => ({ ...b, save: true }));
    try {
      let finalFilePath = filePath;
      let finalBonusPath = bonusFilePath;
      let finalPreviews = isPack ? previews : null;
      // Ya subidos: si el servidor rechaza y se reintenta, no se vuelven a subir
      if (!isPack && !useLink && pendingFile) {
        finalFilePath = await uploadPending(pendingFile, "file");
        setFilePath(finalFilePath);
        setPendingFile(null);
      }
      if (pendingBonus) {
        finalBonusPath = await uploadPending(pendingBonus, "bonus");
        setBonusFilePath(finalBonusPath);
        setPendingBonus(null);
      }
      if (isPack && packFiles.length) {
        const built = await buildPack();
        finalFilePath = built.path;
        finalPreviews = built.previews;
      }
      // Tapa: la nueva encuadrada; si no hay, la guardada; si no, la primera vista previa
      let finalCover = coverRemoved ? "" : coverUrl;
      if (coverFile) {
        setPackStep("Subiendo la tapa…");
        finalCover = await uploadPublicImage(coverFile, "tapa.webp");
      }
      finalCover = finalCover || (finalPreviews?.length ? finalPreviews[0].url : null);
      const res = await fetch(editId ? `/api/products/${editId}` : "/api/products", {
        method: editId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          category,
          ageRange: ageRange || null,
          title: title.trim(),
          description: description.trim(),
          priceCents: precio * 100,
          currency: "ARS",
          coverUrl: finalCover,
          filePath: useLink ? null : finalFilePath,
          externalUrl: useLink ? externalUrl.trim() : "",
          previews: finalPreviews && finalPreviews.length ? finalPreviews : null,
          bonusFilePath: finalBonusPath || null,
          isActive: true,
          isPrivate,
          ...(type === "GAME" ? { shots } : {}),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (j?.code === "PAYOUT_REQUIRED") setNeedsPayout(true);
        throw new Error(j?.error || "No se pudo publicar");
      }
      published.current = true;
      if (draftKey) await deleteDraft(draftKey);
      router.push(`/marketplace/${editId || j.id}`);
    } catch (err) {
      setMsg({ type: "error", text: err.message });
      setPackStep("");
      setBusy((b) => ({ ...b, save: false }));
    }
  }

  const coverPreviewUrl = useMemo(() => (coverFile ? URL.createObjectURL(coverFile) : ""), [coverFile]);
  useEffect(() => () => coverPreviewUrl && URL.revokeObjectURL(coverPreviewUrl), [coverPreviewUrl]);

  if (status === "loading" || !loadedEdit) return <div className="min-h-screen pt-24 text-center text-muted">Cargando…</div>;
  if (status !== "authenticated") {
    return (
      <div className="min-h-screen pt-24 text-center text-fg space-y-4">
        <p>Para publicar contenido tenés que entrar.</p>
        <button onClick={() => signIn(undefined, { callbackUrl: "/ventas/publicar" })} className="px-5 py-2 rounded-xl bg-emerald-600 font-semibold">
          Entrar con Google
        </button>
      </div>
    );
  }

  const preview = { title: title || "Tu título", type, coverUrl: coverPreviewUrl || (coverRemoved ? "" : coverUrl), category };
  const inputCls = "w-full rounded-xl bg-hover border border-line px-4 py-2.5 text-fg placeholder:text-subtle";

  return (
    <div className="min-h-screen bg-app app-glow pt-24 pb-16 text-fg">
      <div className="max-w-5xl mx-auto px-4">
        <h1 className="text-3xl font-extrabold mb-1">{editId ? "Editar contenido" : "＋ Crear"}</h1>
        <p className="text-muted mb-6">
          {editId || typeChosen ? "Cada compra le regala tickets al comprador para participar en sorteos." : "Vendé contenido digital u organizá un sorteo."}
        </p>
        <a href="/guias/creadores" target="_blank" rel="noreferrer" className="-mt-4 mb-6 inline-block text-sm font-semibold text-orange-600 hover:underline dark:text-orange-400">
          📘 Guía: medidas de portada y prompts para crear con IA →
        </a>

        {needsPayout && (
          <div className="mb-6 rounded-xl border border-amber-300/50 bg-amber-400/15 p-4 text-amber-900 dark:text-amber-100 text-sm">
            Para vender necesitás cargar dónde cobrar (CBU/CVU o alias).{" "}
            <Link href="/perfil" className="underline font-semibold">Ir a Mi Perfil → Datos de cobro</Link>
          </div>
        )}

        {draftRestored && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky-500/10 ring-1 ring-sky-500/30 px-4 py-3 text-sm text-sky-900 dark:text-sky-100">
            <span>
              💾 Recuperamos lo que estabas cargando
              {" "}({new Date(draftRestored).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}).
            </span>
            <button type="button" onClick={discardDraft} className="font-semibold underline hover:no-underline">
              Empezar de cero
            </button>
          </div>
        )}
        {!editId && !draftRestored && hasContent && (
          <p className="-mt-4 mb-4 text-xs text-subtle">💾 Se guarda solo mientras cargás: si se refresca la página, no perdés nada.</p>
        )}

        {!typeChosen ? (
          <TypeChooser
            isAdmin={isAdmin}
            onPick={(v) => {
              setType(v);
              if (v === "VIDEO_COURSE") setDeliveryMode("link");
              // "infantil" se pone solo para libros de chicos: si cambiás de tipo, se saca
              if (v !== "KIDS_BOOK" && category === "infantil") {
                setCategory("");
                setAgeRange("");
              }
              setTypeChosen(true);
              window.scrollTo({ top: 0 });
            }}
          />
        ) : (
        <form onSubmit={handleSubmit} className="grid md:grid-cols-[1fr_240px] gap-x-8 gap-y-5 md:items-start">
          <div className="space-y-5 order-1 md:col-start-1 md:row-start-1">
            {/* Qué vas a publicar (ya elegido) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3">
              <span className="flex items-center gap-2 font-semibold">
                <span className="text-2xl">{PRODUCT_TYPES.find((t) => t.value === type)?.icon}</span>
                {PRODUCT_TYPES.find((t) => t.value === type)?.label}
              </span>
              {!editId && (
                <button type="button" onClick={() => setTypeChosen(false)} className="text-sm font-semibold text-orange-600 dark:text-orange-400 hover:underline">
                  Cambiar
                </button>
              )}
            </div>

            {/* Archivos */}
            <div className="rounded-xl border border-line bg-card p-4 space-y-3">
              {isPack ? (
                <PackEditor
                  packFiles={packFiles}
                  previews={previews}
                  blurAll={blurAll}
                  onBlurAll={toggleBlurAll}
                  onAdd={addPackFiles}
                  onRemove={removePackFile}
                  onToggle={(id) => setPackFiles((prev) => prev.map((x) => (x.id === id ? { ...x, blurred: !x.blurred } : x)))}
                  onPaste={pastePackFromClipboard}
                  disabled={busy.save}
                />
              ) : (
              <div>
                {type === "VIDEO_COURSE" && (
                  <div className="mb-3 flex items-end gap-2">
                    <span className="shrink-0"><Tikito expr="guino" size={56} /></span>
                    <div className="rounded-2xl border border-line bg-elev px-3.5 py-2.5 text-[13px] leading-snug shadow-sm">
                      <b className="block text-xs text-orange-600 dark:text-violet-300">Tiketito</b>
                      ¿Es un video? Subilo a <b>YouTube como “No listado”</b> (no aparece en búsquedas) y pegá el link acá con
                      “🔗 Link de descarga”. Se ve en cualquier celu y no ocupa espacio. Solo lo recibe quien compra.
                    </div>
                  </div>
                )}
                <span className="block text-sm font-semibold mb-2">¿Cómo recibe el contenido el comprador? *<Tip>“Subir archivo”: lo guardamos privado y solo lo baja quien compró. “Link”: usás tu Mega, MediaFire o Drive; solo lo ve quien compró.</Tip></span>
                <div className="mb-3 grid grid-cols-2 gap-2">
                  {[
                    ["file", "📁 Subir archivo", "Se guarda privado en Riftea"],
                    ["link", "🔗 Link de descarga", "Mega, MediaFire, Drive…"],
                  ].map(([v, label, hint]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setDeliveryMode(v)}
                      className={`rounded-xl px-3 py-2.5 text-left ring-1 transition ${
                        deliveryMode === v ? "ring-2 ring-orange-500 bg-orange-500/10" : "ring-line bg-card hover:bg-hover"
                      }`}
                    >
                      <span className="block text-sm font-semibold">{label}</span>
                      <span className="block text-[11px] text-muted">{hint}</span>
                    </button>
                  ))}
                </div>
                {deliveryMode === "link" ? (
                  <div>
                    <input
                      value={externalUrl}
                      onChange={(e) => setExternalUrl(e.target.value)}
                      placeholder="https://mega.nz/…"
                      inputMode="url"
                      className="w-full px-3 py-2.5 rounded-xl bg-card ring-1 ring-line text-fg"
                    />
                    <span className="mt-1 block text-xs text-muted">
                      Solo lo ve quien lo compra. Aceptamos {EXTERNAL_HOSTS_TEXT}. Fijate que el link sea público (que no pida permiso) y que no venza.
                    </span>
                    {externalUrl && !normalizeExternalUrl(externalUrl) && (
                      <span className="mt-1 block text-xs text-red-700 dark:text-red-300">Ese link no es de un servicio aceptado o no empieza con https://</span>
                    )}
                  </div>
                ) : (
                <>
                <span className="block text-sm font-semibold mb-1">Archivo que recibe el comprador *</span>
                <span className="block text-xs text-muted mb-2">PDF, ePub, ZIP, HTML interactivo, audio o video. Hasta {MAX_FILE_MB} MB. Se guarda privado.</span>
                <input type="file" accept={type === "GAME" ? ".html,text/html" : FILE_ACCEPT} onChange={(e) => selectPrivate(e, "file")} disabled={busy.save} className="block w-full text-sm file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-black/10 dark:file:bg-white/15 file:text-fg" />
                {(pendingFile || filePath) && (
                  <span className="text-xs text-emerald-700 dark:text-emerald-300">
                    ✓ {fileName || "Archivo listo"}{pendingFile ? " · se sube al publicar" : ""}
                  </span>
                )}
                </>
                )}
              </div>
              )}
              <div>
                <span className="block text-sm font-semibold mb-1">Bonus (opcional)</span>
                <input type="file" accept={FILE_ACCEPT} onChange={(e) => selectPrivate(e, "bonus")} disabled={busy.save} className="block w-full text-sm file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-black/10 dark:file:bg-white/15 file:text-fg" />
                {(pendingBonus || bonusFilePath) && (
                  <span className="text-xs text-emerald-700 dark:text-emerald-300">
                    ✓ {pendingBonus ? `${pendingBonus.name} · se sube al publicar` : "Bonus actual"}
                  </span>
                )}
              </div>
            </div>

            {/* Categoría + edad */}
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-sm font-semibold mb-2">{categoryFieldLabel(type)} <span className="text-red-600">*</span></span>
                <select
                  value={categoriesFor(type).some((c) => c.value === category) ? category : ""}
                  onChange={(e) => setCategory(e.target.value)}
                  className={`${inputCls} ${!categoriesFor(type).some((c) => c.value === category) ? "ring-1 ring-amber-400" : ""}`}
                >
                  <option value="">Elegí {type === "GAME" ? "qué tipo de juego es" : type === "PHOTO" ? "qué tipo de imágenes son" : "una"}…</option>
                  {categoriesFor(type).map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-sm font-semibold mb-2">Clasificación por edad <span className="text-red-600">*</span></span>
                <select value={ageRange} onChange={(e) => setAgeRange(e.target.value)} className={`${inputCls} ${!ageRange ? "ring-1 ring-amber-400" : ""}`} required>
                  <option value="">Elegí para qué edad es…</option>
                  {AGE_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>{a.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="block text-sm font-semibold mb-2">Título</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => setTitle((t) => titleCase(t))} maxLength={160} placeholder="Ej. Cuaderno de actividades: los animales" className={inputCls} />
            </label>

            {type === "GAME" && (
              <div className="rounded-xl border border-line bg-card p-3">
                <span className="block text-sm font-semibold">📸 Capturas del juego <span className="font-normal text-muted">(hasta {MAX_SHOTS})</span></span>
                <span className="block text-xs text-muted mb-2">
                  Momentos llamativos de la partida. Se ven en la página del juego, en &quot;Así se juega&quot;, antes de comprarlo.
                </span>
                <div className="flex flex-wrap gap-2">
                  {shots.map((u, i) => (
                    <div key={u} className="relative h-28 w-20 overflow-hidden rounded-lg ring-1 ring-line bg-hover">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u} alt={`Captura ${i + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setShots((l) => l.filter((x) => x !== u))}
                        className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-xs text-white"
                        aria-label="Quitar captura"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {shots.length < MAX_SHOTS && (
                    <label className={`grid h-28 w-20 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-line text-center text-xs text-muted hover:bg-hover ${shotBusy ? "opacity-50" : ""}`}>
                      {shotBusy ? "Subiendo…" : "＋ Agregar"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        hidden
                        disabled={shotBusy}
                        onChange={async (e) => {
                          const files = [...(e.target.files || [])].slice(0, MAX_SHOTS - shots.length);
                          e.target.value = "";
                          if (!files.length) return;
                          setShotBusy(true);
                          try {
                            for (const f of files) {
                              const small = await shrinkImage(f, 1400, 0.85);
                              const url = await uploadPublicImage(small, "captura.jpg");
                              setShots((l) => (l.length < MAX_SHOTS ? [...l, url] : l));
                            }
                          } catch (err) {
                            setMsg({ type: "error", text: err.message });
                          } finally {
                            setShotBusy(false);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            <label className="block">
              <span className="block text-sm font-semibold mb-2">Descripción</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={4000} placeholder="Qué incluye, cuántas páginas, para quién es…" className={inputCls} />
            </label>

            {sharePct > 0 && (
              <label className="block rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
                <span className="block text-sm font-semibold mb-2">💰 ¿Cuánto querés recibir por cada venta?</span>
                <input
                  inputMode="numeric"
                  value={netInput ?? (netFromPrice ? String(netFromPrice) : "")}
                  onChange={(e) => onNetChange(e.target.value)}
                  onBlur={() => setNetInput(null)}
                  placeholder={chancePrice ? String(Math.floor((chancePrice * 3 * sharePct) / 100)) : "1800"}
                  className={inputCls}
                />
                <span className="block text-xs mt-1 text-muted">
                  Calculamos el precio solo. Cada {money.format(chancePrice || 2000)} del precio le regala 1 chance al comprador (5 chances = 1 ticket),
                  y una parte de esa plata va al pozo de los premios: por eso el precio es más alto que lo que recibís.
                </span>
                <span className="mt-2 block rounded-lg bg-amber-400/15 px-2.5 py-2 text-xs text-amber-900 dark:text-amber-100">
                  🎁 <b>Por qué te conviene:</b> quien compra tu contenido no solo se lleva lo tuyo, también participa por premios
                  valiosos en los sorteos de Riftea. Eso hace que tu contenido sea más fácil de vender y que te compren más.
                </span>
                {precio > 0 && netFromPrice > 0 && !belowMin && !offStep && (
                  <div className="mt-2 rounded-lg bg-card p-2.5 text-xs space-y-1 ring-1 ring-line">
                    <div className="flex justify-between font-bold text-sm">
                      <span>Precio de venta</span>
                      <span>{money.format(precio)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-semibold">
                      <span>Para vos ({sharePct}%)</span>
                      <span>{money.format(netFromPrice)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Pozo de premios ({chances} {chances === 1 ? "chance" : "chances"} de regalo)</span>
                      <span>{money.format(chances * potPerChance)}</span>
                    </div>
                    <div className="flex justify-between text-muted">
                      <span>Riftea</span>
                      <span>{money.format(Math.max(0, precio - netFromPrice - chances * potPerChance))}</span>
                    </div>
                  </div>
                )}
              </label>
            )}

            <label className="block">
              <span className="block text-sm font-semibold mb-2">{sharePct > 0 ? "Precio de venta (ARS)" : "Precio (ARS)"}<Tip expr="festejo">Cada {chancePrice ? money.format(chancePrice) : "$2.000"} del precio le regala 1 chance al comprador para los sorteos (5 chances = 1 ticket). Por eso el precio va de a {chancePrice ? money.format(chancePrice) : "$2.000"}.</Tip></span>
              <input inputMode="numeric" value={priceARS} onChange={(e) => setPriceARS(onlyDigits(e.target.value))} placeholder={chancePrice ? String(chancePrice * 3) : "6000"} className={inputCls} />
              <span className={`block text-xs mt-1 ${belowMin || offStep ? "text-red-700 dark:text-red-300" : "text-muted"}`}>
                {belowMin
                  ? `El mínimo es ${money.format(chancePrice)} (el valor de una chance).`
                  : offStep
                  ? `Tiene que ir de a ${money.format(chancePrice)}: probá ${money.format(Math.floor(precio / chancePrice) * chancePrice)} o ${money.format(Math.ceil(precio / chancePrice) * chancePrice)}.`
                  : chances > 0
                  ? `🎟 El comprador recibe ${giftText(chances)} de regalo.`
                  : `Va de a ${money.format(chancePrice || 0)}. Cada ${money.format(chancePrice || 0)} = 1 chance de regalo.`}
              </span>
            </label>

            {/* Visibilidad */}
            <div>
              <span className="block text-sm font-semibold mb-2">¿Quién lo puede ver?</span>
              {listingLocked ? (
                <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
                  🔗 <b>Sin listar</b> por la moderación: solo lo compra quien tenga el link.
                </div>
              ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {[
                  { v: false, icon: "🌎", title: "Público", text: "Aparece en el marketplace y en las búsquedas." },
                  { v: true, icon: "🔗", title: "Oculto", text: "No aparece en el marketplace. Solo lo compra quien tenga el link." },
                ].map((o) => (
                  <button
                    type="button"
                    key={String(o.v)}
                    onClick={() => setIsPrivate(o.v)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition ${
                      isPrivate === o.v ? "border-orange-500 bg-orange-500/10" : "border-line bg-card hover:bg-hover"
                    }`}
                  >
                    <div className="text-sm font-semibold">{o.icon} {o.title}</div>
                    <div className="text-xs text-muted leading-snug">{o.text}</div>
                  </button>
                ))}
              </div>
              )}
              <p className="mt-2 text-xs text-muted">
                Todo contenido nuevo (o con cambios en el archivo, el título, la descripción o la tapa) lo revisa un admin antes de publicarse.
              </p>
            </div>
          </div>

          {/* Enviar: en celular va después de la tapa */}
          <div className="space-y-5 order-3 md:col-start-1 md:row-start-2">
            {msg && (
              <div className={`rounded-xl p-3 text-sm ${msg.type === "error" ? "bg-red-500/20 text-red-900 dark:text-red-100" : "bg-emerald-500/20 text-emerald-900 dark:text-emerald-100"}`}>
                {msg.text}
              </div>
            )}

            {role === "SUPERADMIN" && type !== "TICKET" && (
              <div className="rounded-xl border border-violet-400/40 bg-violet-500/10 p-3">
                <UnlockCodeEditor productId={editId || null} />
              </div>
            )}

            <button type="submit" disabled={busy.save} className="w-full py-3 rounded-xl font-extrabold bg-gradient-to-r from-lime-400 to-emerald-600 text-slate-900 disabled:opacity-50">
              {busy.save ? packStep || "Guardando…" : editId ? "Guardar cambios" : "Publicar"}
            </button>
          </div>

          {/* Tapa + vista previa */}
          <div className="space-y-3 order-2 md:col-start-2 md:row-start-1 md:row-span-2">
            <ImageFramer
              key={`${editId || "nuevo"}-${framerKey}`}
              aspect={2 / 3}
              fileName="tapa.webp"
              label="Tapa"
              maxWidthClass="max-w-[16rem]"
              initialUrl={coverUrl}
              initialFile={autoCover}
              disabled={busy.save}
              globalPaste={!isPack}
              onChange={(f) => {
                setCoverFile(f || null);
                setCoverRemoved(!f);
              }}
            />
            <p className="text-xs text-muted">
              Hacé clic, soltá una imagen o pegala con Ctrl+V. Arrastrala para encuadrar. Si no ponés tapa, se usa la primera imagen del pack o se arma una con el título.
            </p>
            <div>
              <span className="block text-xs font-semibold text-muted mb-1.5">Así se ve en el marketplace</span>
              <div className="w-32">
                <ProductCover product={preview} className="w-full" />
              </div>
            </div>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

/* ============ Paso 1: ¿qué vas a publicar? ============ */
const TYPE_HINTS = {
  PDF_COURSE: "Subís el PDF y la tapa se arma sola",
  KIDS_BOOK: "Cuentos y actividades para leer y pintar en la página",
  EBOOK: "PDF o ePub",
  VIDEO_COURSE: "Archivo o link de Drive, Mega…",
  TEMPLATE: "Canva, Notion, planillas, diseños",
  PHOTO: "Soltás las imágenes y listo",
  AUDIO: "Música, pistas, audiolibros",
  GAME: "Un archivo .html que se juega en la página",
  FILE: "Cualquier otro archivo",
};

function TypeChooser({ onPick, isAdmin = false }) {
  return (
    <div>
      <h2 className="text-lg font-bold">📚 Vender contenido digital</h2>
      <p className="mb-3 text-sm text-muted">Cada compra le regala tickets al comprador para participar en los sorteos.</p>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
        {PRODUCT_TYPES.filter((t) => !t.adminOnly || isAdmin).map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => onPick(t.value)}
            className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-card p-3 text-left transition hover:-translate-y-0.5 hover:border-orange-400 hover:shadow-lg sm:flex-row sm:items-center sm:gap-4 sm:p-4"
          >
            <span className="flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl bg-hover text-xl sm:text-2xl">{t.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight text-fg sm:text-base">{t.label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-muted sm:text-xs">{TYPE_HINTS[t.value]}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Sorteo: aparte, para que no se confunda con vender contenido */}
      <div className="my-8 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-subtle">
        <span className="h-px flex-1 bg-line" /> o también <span className="h-px flex-1 bg-line" />
      </div>
      <h2 className="text-lg font-bold">🎁 Organizar un sorteo</h2>
      <p className="mb-3 text-sm text-muted">Publicás un premio (un producto o un servicio) y la gente participa con sus tickets.</p>
      <Link
        href="/admin/crear-sorteo"
        className="flex items-center gap-4 rounded-2xl border border-orange-400/60 bg-gradient-to-br from-orange-500/10 to-violet-500/10 p-4 transition hover:-translate-y-0.5 hover:shadow-lg sm:max-w-md"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-2xl">🎁</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-fg">Crear un sorteo</span>
          <span className="block text-xs text-muted">Se sortea solo con azar verificable</span>
        </span>
        <span className="text-xl text-muted">→</span>
      </Link>
    </div>
  );
}

/* ============ Pack de imágenes (fondos de pantalla) ============ */
function PackEditor({ packFiles, previews, blurAll, onBlurAll, onAdd, onRemove, onToggle, onPaste, disabled }) {
  const [drag, setDrag] = useState(false);
  const hasNew = packFiles.length > 0;
  return (
    <div className="space-y-3">
      <div>
        <span className="block text-sm font-semibold mb-1">Imágenes del pack *</span>
        <span className="block text-xs text-muted">
          JPG, PNG o WebP, hasta {MAX_IMAGE_MB} MB cada una (máximo {MAX_PREVIEWS}). El comprador recibe un .zip con los originales en
          calidad completa. En la página solo se muestran vistas previas chicas y con marca de agua.
        </span>
      </div>

      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          onAdd(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center cursor-pointer transition-colors ${
          drag ? "border-orange-500 bg-orange-500/10" : "border-line hover:bg-hover"
        } ${disabled ? "pointer-events-none opacity-60" : ""}`}
      >
        <span className="text-2xl">🖼️</span>
        <span className="text-sm font-semibold">Elegí, soltá o pegá (Ctrl+V) las imágenes</span>
        <span className="text-xs text-muted">Podés agregar varias a la vez · {packFiles.length}/{MAX_PREVIEWS}</span>
        <input type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onAdd(e.target.files)} />
      </label>
      <button
        type="button"
        onClick={onPaste}
        disabled={disabled || packFiles.length >= MAX_PREVIEWS}
        className="inline-flex items-center gap-1.5 rounded-lg bg-hover hover:bg-black/10 dark:hover:bg-white/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
      >
        📋 Pegar imagen copiada
      </button>

      {/* Protección */}
      <label className="flex items-start gap-3 rounded-xl bg-hover px-3 py-2.5 cursor-pointer">
        <input type="checkbox" checked={blurAll} onChange={(e) => onBlurAll(e.target.checked)} className="mt-1 accent-orange-500" />
        <span className="text-sm">
          <b>Difuminar las vistas previas</b>
          <span className="block text-xs text-muted">
            Se ve la idea de cada fondo pero no se puede usar. Sin difuminar igual llevan marca de agua y baja resolución. Podés cambiarlo en cada imagen.
          </span>
        </span>
      </label>

      {hasNew ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {packFiles.map((it) => (
            <div key={it.id} className="group relative overflow-hidden rounded-lg ring-1 ring-line bg-hover">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.url} alt="" className={`aspect-[3/4] w-full object-cover ${it.blurred ? "blur-[6px] scale-110" : ""}`} />
              <button
                type="button"
                onClick={() => onToggle(it.id)}
                className="absolute bottom-1 left-1 right-1 rounded-md bg-black/60 px-1.5 py-1 text-[10px] font-semibold text-white backdrop-blur"
                title="Cambiar cómo se ve en la página"
              >
                {it.blurred ? "🔒 Difuminada" : "👁 Con marca de agua"}
              </button>
              <button
                type="button"
                onClick={() => onRemove(it.id)}
                aria-label="Quitar imagen"
                className="absolute top-1 right-1 h-6 w-6 rounded-full bg-black/60 text-xs text-white"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : previews.length ? (
        <div>
          <p className="text-xs text-muted mb-2">Pack actual ({previews.length} imágenes). Si agregás imágenes nuevas, reemplazan al pack entero.</p>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {previews.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p.url} src={p.url} alt="" className="aspect-[3/4] w-full rounded-lg object-cover ring-1 ring-line" />
            ))}
          </div>
        </div>
      ) : null}
      {hasNew && <p className="text-xs text-muted">{packFiles.length} imágenes · se suben al publicar.</p>}
    </div>
  );
}

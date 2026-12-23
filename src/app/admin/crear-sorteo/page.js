// src/app/admin/crear-sorteo/page.js
"use client";

import VideoLinkField from "@/components/ui/VideoLinkField";
import { parseVideoUrl } from "@/lib/video-embed";
import { titleCase } from "@/lib/title-case";
import ImageFramer from "@/components/ui/ImageFramer";
import { useEffect, useMemo, useRef, useState } from "react";
import { getDraft, saveDraft, deleteDraft } from "@/lib/draft-store";
import { useRouter } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import useRaffleConfig from "@/hooks/useRaffleConfig";
import Image from "next/image";
import DateTimePicker from "@/components/ui/DateTimePicker";
import Tip from "@/components/tikito/Tip";
import { ServiceZonePicker } from "@/components/ui/ServiceZone";

/* =======================
   Zona horaria (AR)
   ======================= */
const AR_TZ = "America/Argentina/Buenos_Aires";
const AR_OFFSET_MIN = 180; // UTC-03:00 -> sumar 180 min para pasar a UTC

function pad(n) { return String(n).padStart(2, "0"); }

/** Convierte Date a "YYYY-MM-DDTHH:mm" como si fuera hora AR, para <input type="datetime-local"> */
function dateToArInputValue(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: AR_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Convierte Date a "YYYY-MM-DD" como si fuera fecha AR, para <input type="date"> */
function dateToArDateInputValue(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: AR_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(date); // "YYYY-MM-DD"
}

/** Convierte Date a HH:mm como si fuera hora AR (para <input type="time">) */
function dateToArTimeInputValue(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: AR_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return fmt.format(date); // "HH:mm"
}

/** Parsea "YYYY-MM-DDTHH:mm" (hora AR) a ISO UTC */
function arLocalInputToUtcISO(inputStr = "") {
  if (!inputStr) return null;
  const m = String(inputStr).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [_, y, mo, d, h, mi] = m.map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi);
  const utcMs = ms + AR_OFFSET_MIN * 60 * 1000;
  return new Date(utcMs).toISOString();
}

/** Combina "YYYY-MM-DD" + "HH:mm" (hora AR) a ISO UTC */
function arDateTimeToUtcISO(dateStr = "", timeStr = "") {
  if (!dateStr || !timeStr) return null;
  return arLocalInputToUtcISO(`${dateStr}T${timeStr}`);
}

/** Epoch UTC (ms) desde "YYYY-MM-DDTHH:mm" en AR */
function arLocalInputToEpochUtcMs(inputStr = "") {
  const iso = arLocalInputToUtcISO(inputStr);
  return iso ? Date.parse(iso) : NaN;
}

/** Fecha AR "hoy" vs otra fecha "YYYY-MM-DD" */
function isArSameDay(dateStr) {
  if (!dateStr) return false;
  const todayAr = dateToArDateInputValue(new Date());
  return todayAr === dateStr;
}

/** Fecha AR: dateStr (YYYY-MM-DD) es futura (mañana o más) */
function isArFutureDay(dateStr) {
  if (!dateStr) return false;
  const todayAr = dateToArDateInputValue(new Date());
  return dateStr > todayAr; // strings YYYY-MM-DD comparan bien lexicográficamente
}

/** Badge UI */
function tzBadge() {
  return "Hora Argentina (UTC-03:00)";
}

/* =======================
   Helpers existentes
   ======================= */
function onlyDigits(s = "") { return String(s).replace(/[^\d]/g, ""); }
function parseIntOrNull(v) { if (v === "" || v == null) return null; const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : null; }
function normalizeThousandRule(raw) {
  const clean = onlyDigits(raw);
  if (!clean) return null;
  const n = parseInt(clean, 10);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1000 ? n * 1000 : n;
}

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/jpg", "image/avif"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

async function resizeImageFile(file, maxW = 1600, quality = 0.85) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bitmap.width);
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, w, h);
  let blob = await new Promise((r) => canvas.toBlob(r, "image/webp", quality));
  if (!blob) blob = await new Promise((r) => canvas.toBlob(r, file.type || "image/jpeg", 0.9));
  const name = (file.name || "upload").replace(/\.\w+$/, ".webp");
  return new File([blob], name, { type: blob.type });
}

// Probabilidad de ganar con k tickets en un total de N tickets: 1 - ((N-1)/N)^k
function probabilityPct(k, total) {
  const kk = parseIntOrNull(k);
  const tt = parseIntOrNull(total);
  if (!kk || !tt || kk <= 0 || tt <= 0) return null;
  const p = 1 - Math.pow((tt - 1) / tt, kk);
  return Math.max(0, Math.min(1, p)) * 100;
}

/* =======================
   UI: Modal Términos
   ======================= */
function TermsModal({ open, onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <div className="max-w-2xl w-full bg-elev text-fg rounded-2xl border border-line shadow-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-line flex items-center justify-between">
          <h3 className="text-lg font-semibold">Términos y condiciones del sorteo</h3>
          <button onClick={onClose} className="px-3 py-1 bg-card rounded-lg hover:bg-hover">Cerrar</button>
        </div>
        <div className="p-5 space-y-3 text-sm leading-relaxed text-fg max-h-[70vh] overflow-y-auto">
          <p className="text-xs text-amber-700 dark:text-amber-300">Borrador de bases y condiciones. Pendiente de revisión legal.</p>
          <p><b>1. Organizador.</b> Quien crea el sorteo es responsable del premio: que exista, que sea legal y que se entregue tal como se describe. Riftea es la plataforma que administra la participación y el sorteo.</p>
          <p><b>2. Revisión.</b> Todo sorteo queda en revisión hasta que un administrador lo aprueba. Antes de eso no acepta participaciones.</p>
          <p><b>3. Participación.</b> Se participa con chances: cada $2.000 en productos digitales de Riftea da 1 chance (5 chances = 1 ticket), que se pueden repartir entre sorteos. Cada chance es un número en el sorteo. Una persona no puede tener más del 50% de las chances de un sorteo.</p>
          <p><b>4. Identidad.</b> Para participar se pide el DNI una sola vez. El ganador debe coincidir con ese DNI para recibir el premio.</p>
          <p><b>5. Sorteo.</b> Se hace automáticamente cuando se completa el cupo, con azar público (drand) verificable por cualquiera. El orden completo queda publicado.</p>
          <p><b>5 bis. Sorteo en una fecha (“me arriesgo”).</b> Si el organizador eligió una fecha, a esa hora se sortea con las personas que haya participado, aunque no se complete el cupo. El organizador entrega el premio completo y cobra solo lo recaudado. Si participa una sola persona, gana directamente solo si el organizador lo aceptó al crear el sorteo; si no, se cancela y recupera sus chances. Sin participantes, se cancela.</p>
          <p><b>6. Reclamo del premio.</b> El ganador tiene 20 días para tocar “Reclamar”. Si no lo hace, el premio pasa al siguiente del ranking.</p>
          <p><b>7. Entrega.</b> El organizador se contacta con el ganador y entrega el premio. Lo recaudado para el premio se libera al organizador cuando confirma la entrega con la palabra clave del ganador.</p>
          <p><b>7 bis. Servicios.</b> Si el premio es un servicio, el organizador indica la zona donde lo presta. Si el ganador está fuera de esa zona y el organizador considera que no es viable prestarlo, puede entregarle en su lugar el valor del premio en dinero, coordinándolo con el ganador.</p>
          <p><b>8. Vencimiento o cancelación.</b> Si el sorteo vence sin completar el cupo o se cancela, las chances vuelven a sus dueños para usarlas en otro sorteo.</p>
          <p><b>9. Premios prohibidos.</b> No se admiten premios prohibidos por ley, armas, sustancias controladas, dinero en efectivo ni nada que requiera habilitación que el organizador no tenga.</p>
          <p><b>10. Anulación.</b> Riftea puede suspender o anular un sorteo ante irregularidades, datos falsos o incumplimiento de estas bases.</p>
        </div>
      </div>
    </div>
  );
}

export default function CrearSorteoAdminPage() {
  const { potContributionPerTicket: configPot } = useRaffleConfig();
  // Código amigo: si se aplica, cambia cuánto de cada ticket va al premio
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState(null); // { code, potPerTicket, text }
  const [promoMsg, setPromoMsg] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const POT_CONTRIBUTION_CLIENT = promo?.potPerTicket ?? configPot;
  async function applyPromo() {
    setPromoBusy(true);
    setPromoMsg("");
    try {
      const res = await fetch(`/api/promo-codes/check?code=${encodeURIComponent(promoInput)}`, { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "Código inválido");
      setPromo(j.promo);
    } catch (e) {
      setPromo(null);
      setPromoMsg(e.message);
    } finally {
      setPromoBusy(false);
    }
  }
  const router = useRouter();
  const { data: session, status } = useSession();

  // ----- estado formulario
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  // Categoría & mínimo de tickets (UX)
  const [category, setCategory] = useState("");
  const [minTicketsPerParticipant, setMinTickets] = useState(1);
  const [minTicketsMandatory, setMinTicketsMandatory] = useState(false);

  // 🚚 Envío gratis / acordar entrega
  const [freeShipping, setFreeShipping] = useState(false);
  // 🔁 Loop: cantidad total de vueltas (1 = sorteo único)
  const [loopTotal, setLoopTotal] = useState(1);

  // Entradas crudas (strings)
  const [prizeValueInput, setPrizeValueInput] = useState("");
  const [participantGoal, setParticipantGoal] = useState("");
  // Ampliar tickets: siempre partiendo del mínimo que cubre el premio (el número base no se muestra)
  const [extraOn, setExtraOn] = useState(false);
  const [extraTickets, setExtraTickets] = useState(0);

  // INICIO: sólo fecha en creación; si es futura, se habilita horario
  const [startMode, setStartMode] = useState("now"); // "now" | "scheduled"
  const [startsDate, setStartsDate] = useState(""); // "YYYY-MM-DD" (AR)
  const [startsTime, setStartsTime] = useState(""); // "HH:mm" (AR) — se habilita si startsDate > hoy

  // FIN: sigue siendo datetime-local (AR)
  const [endsAt, setEndsAt] = useState(""); // "YYYY-MM-DDTHH:mm" (AR)
  const [endMode, setEndMode] = useState("full"); // "full" | "deadline" (me arriesgo)
  const [singleOk, setSingleOk] = useState(false); // con 1 sola persona, entrega igual
  // 📍 Servicios: zona donde se presta
  const [serviceArea, setServiceArea] = useState(null); // { zone, lat, lng, radiusKm }

  // Video YouTube (opcional)
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeError, setYoutubeError] = useState("");

  // Imagen: archivo + preview + crop
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [croppedDataUrl, setCroppedDataUrl] = useState("");

  const [imageError, setImageError] = useState("");
  const [uploading, setUploading] = useState(false);

  // Visibilidad
  const [isPrivate, setIsPrivate] = useState(false);

  // Términos
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  // UI
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 💾 Borrador: se guarda solo mientras cargás (en este navegador), así un refresco no borra nada
  const draftKey = session?.user?.id ? `sorteo:${session.user.id}` : null;
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(null); // fecha del borrador recuperado
  const [initialImage, setInitialImage] = useState(null);
  const [framerKey, setFramerKey] = useState(0);
  const published = useRef(false);

  useEffect(() => {
    if (!draftKey || draftReady) return;
    (async () => {
      const d = await getDraft(draftKey);
      if (d && (d.title || d.description || d.prizeValueInput || d.file)) {
        setTitle(d.title || "");
        setDescription(d.description || "");
        setCategory(d.category || "");
        setMinTickets(d.minTicketsPerParticipant || 1);
        setMinTicketsMandatory(!!d.minTicketsMandatory);
        setFreeShipping(!!d.freeShipping);
        setLoopTotal(d.loopTotal || 1);
        setPrizeValueInput(d.prizeValueInput || "");
        setExtraOn(!!d.extraOn);
        setExtraTickets(d.extraTickets || 0);
        setStartMode(d.startMode || "now");
        setStartsDate(d.startsDate || "");
        setStartsTime(d.startsTime || "");
        setEndMode(d.endMode || "full");
        setEndsAt(d.endsAt || "");
        setSingleOk(!!d.singleOk);
        setServiceArea(d.serviceArea || null);
        setYoutubeUrl(d.youtubeUrl || "");
        setIsPrivate(!!d.isPrivate);
        setPromoInput(d.promoInput || "");
        if (d.file instanceof Blob) {
          const f = new File([d.file], "premio.webp", { type: d.file.type || "image/webp" });
          setFile(f);
          setInitialImage(f);
          setFramerKey((k) => k + 1);
        }
        setDraftRestored(d.savedAt || Date.now());
      }
      setDraftReady(true);
    })();
  }, [draftKey, draftReady]);

  const draftData = {
    title, description, category, minTicketsPerParticipant, minTicketsMandatory, freeShipping, loopTotal,
    prizeValueInput, extraOn, extraTickets, startMode, startsDate, startsTime, endMode, endsAt, singleOk,
    serviceArea, youtubeUrl, isPrivate, promoInput, file,
  };
  const hasContent = !!(title || description || prizeValueInput || file);
  const draftJson = JSON.stringify({ ...draftData, file: file ? `${file.size}-${file.lastModified}` : null });

  useEffect(() => {
    if (!draftKey || !draftReady || published.current) return;
    const t = setTimeout(() => {
      if (hasContent) saveDraft(draftKey, draftData);
      else deleteDraft(draftKey);
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftJson, draftKey, draftReady]);

  // Aviso del navegador si querés cerrar con cosas cargadas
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
    setTitle(""); setDescription(""); setCategory(""); setMinTickets(1); setMinTicketsMandatory(false);
    setFreeShipping(false); setLoopTotal(1); setPrizeValueInput(""); setParticipantGoal(""); setExtraOn(false); setExtraTickets(0);
    setStartMode("now"); setStartsDate(""); setStartsTime(""); setEndMode("full"); setEndsAt("");
    setSingleOk(false); setServiceArea(null); setYoutubeUrl(""); setIsPrivate(false); setPromoInput("");
    setFile(null); setInitialImage(null); setFramerKey((k) => k + 1);
    setDraftRestored(null);
  }

  const isAuthLoading = status === "loading";

  const moneyFmt = useMemo(
    () => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }),
    []
  );

  // Valor del premio normalizado
  const prizeValueNormalized = useMemo(() => normalizeThousandRule(prizeValueInput), [prizeValueInput]);

  // Tickets totales necesarios para cubrir el premio
  const totalTicketsNeeded = useMemo(() => {
    if (!prizeValueNormalized || !POT_CONTRIBUTION_CLIENT) return null;
    return Math.ceil(prizeValueNormalized / POT_CONTRIBUTION_CLIENT);
  }, [prizeValueNormalized, POT_CONTRIBUTION_CLIENT]);

  // Mínimo de participantes UX
  const minParticipantsUX = useMemo(() => {
    if (!totalTicketsNeeded) return null;
    const m = Math.max(1, Number(minTicketsPerParticipant || 1));
    return Math.ceil(totalTicketsNeeded / (minTicketsMandatory ? m : 1));
  }, [totalTicketsNeeded, minTicketsPerParticipant, minTicketsMandatory]);

  // Cupo = mínimo + extras (si no amplía, vacío → el servidor usa el mínimo)
  useEffect(() => {
    if (extraOn && extraTickets > 0 && minParticipantsUX) setParticipantGoal(String(minParticipantsUX + extraTickets));
    else setParticipantGoal("");
  }, [extraOn, extraTickets, minParticipantsUX]);

  // preview del archivo
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // auth
  useEffect(() => {
    if (status === "unauthenticated") signIn(undefined, { callbackUrl: "/admin/crear-sorteo" });
  }, [status, router]);

  // Tope dinámico del stepper (≥2 participantes)
  const totalParticipantsEstimado = useMemo(() => {
    const explicit = parseIntOrNull(participantGoal);
    if (explicit && explicit > 0) return explicit;
    return minParticipantsUX || null;
  }, [participantGoal, minParticipantsUX]);

  const maxMinTickets = useMemo(() => {
    if (!totalParticipantsEstimado) return 1;
    return Math.max(1, Math.floor(totalParticipantsEstimado / 2));
  }, [totalParticipantsEstimado]);

  useEffect(() => {
    setMinTickets((v) => Math.min(Math.max(1, v), maxMinTickets));
  }, [maxMinTickets]);

  // Mínimos para inputs (AR) con pequeño colchón
  function addMs(d, ms) { return new Date(d.getTime() + ms); }
  const minEndInputAR = useMemo(() => dateToArInputValue(addMs(new Date(), 60_000)), []);
  const todayArStr = useMemo(() => dateToArDateInputValue(new Date()), []);
  const tomorrowArStr = useMemo(() => dateToArDateInputValue(new Date(Date.now() + 86_400_000)), []);
  const isFutureStartDay = isArFutureDay(startsDate);

  // Validaciones
  const validate = () => {
    if (!title.trim()) return "El título es requerido";
    if (!description.trim()) return "La descripción no puede estar vacía";
    if (!termsAccepted) return "Debes aceptar los términos y condiciones";

    const prizeFinal = normalizeThousandRule(prizeValueInput);
    if (!prizeFinal || prizeFinal < 1000) {
      return "El valor del premio es obligatorio y debe ser un entero ≥ 1000";
    }

    if (String(participantGoal).trim() !== "") {
      const goalInt = parseIntOrNull(participantGoal);
      if (!goalInt || goalInt <= 0) return "La cantidad de chances debe ser un entero mayor a 0";

      if (!POT_CONTRIBUTION_CLIENT) return "Cargando configuración de precios… probá de nuevo en un segundo";
      const baseNeeded = Math.ceil(prizeFinal / POT_CONTRIBUTION_CLIENT);
      const divisor = minTicketsMandatory ? Math.max(1, Number(minTicketsPerParticipant || 1)) : 1;
      const minParticipantsNeeded = Math.ceil(baseNeeded / divisor);

      if (goalInt < minParticipantsNeeded) {
        return `La cantidad de chances debe ser ≥ ${minParticipantsNeeded}`;
      }
    }

    // INICIO: reglas
    if (startMode === "scheduled" && (!startsDate || !isArFutureDay(startsDate))) {
      return "Para programarlo elegí un día futuro (o pasá a Iniciar ahora).";
    }
    if (startsDate) {
      if (isArSameDay(startsDate)) {
        // hoy: empieza ya
      } else if (isArFutureDay(startsDate)) {
        if (!startsTime) return "Elegí un horario para la fecha de inicio (solo para días futuros).";
        const startIso = arDateTimeToUtcISO(startsDate, startsTime);
        if (!startIso) return "Fecha/hora de inicio inválida";
        const startUtc = Date.parse(startIso);
        const nowUtc = Date.now();
        const GRACE_MS = 60_000;
        if (startUtc <= nowUtc + GRACE_MS) return "La fecha de inicio debe ser futura (Hora AR).";
      } else {
        return "La fecha de inicio no puede ser anterior a hoy (Hora AR).";
      }
    }

    if (endMode === "deadline" && !endsAt) return "Elegí el día y la hora en que se sortea.";
    if (category === "Servicios") {
      if (!serviceArea?.zone || serviceArea.zone.trim().length < 3) return "Escribí la zona donde prestás el servicio.";
      if (serviceArea.lat == null) return "Marcá en el mapa dónde prestás el servicio.";
    }

    // FIN: debe ser futuro y si hay inicio futuro, fin > inicio
    if (endsAt) {
      const endUtc = arLocalInputToEpochUtcMs(endsAt);
      if (!Number.isFinite(endUtc)) return "Fecha de finalización inválida";
      const nowUtc = Date.now();
      const GRACE_MS = 60_000;
      if (endUtc <= nowUtc + GRACE_MS) return "La fecha de finalización debe ser futura (Hora AR)";

      if (startsDate && isArFutureDay(startsDate) && startsTime) {
        const startIso = arDateTimeToUtcISO(startsDate, startsTime);
        const startUtc = startIso ? Date.parse(startIso) : NaN;
        if (Number.isFinite(startUtc) && endUtc <= startUtc + GRACE_MS) {
          return "La fecha de finalización debe ser posterior a la de inicio.";
        }
      }
    }

    if (file) {
      if (!ALLOWED_TYPES.includes(file.type)) return "Formato de imagen no soportado (usa JPG/PNG/WebP/AVIF)";
      if (file.size > MAX_FILE_BYTES) return "La imagen supera el tamaño máximo (10MB)";
    }

    if (minTicketsPerParticipant < 1) return "El mínimo de chances por participante debe ser al menos 1";
    if (minTicketsPerParticipant > maxMinTickets) {
      return `El mínimo de tickets por participante no puede superar ${maxMinTickets} (asegura que haya al menos 2 participantes).`;
    }

    // Video (opcional): YouTube, Instagram, TikTok o Facebook
    if (youtubeUrl.trim()) {
      const v = parseVideoUrl(youtubeUrl.trim());
      if (v?.error) return v.error;
    }

    return null;
  };

  // Subida de imagen
  const maybeUploadImage = async () => {
    if (!file && !croppedDataUrl) return null;
    setImageError("");
    setUploading(true);
    try {
      const fd = new FormData();

      if (croppedDataUrl) {
        fd.append("dataUrl", croppedDataUrl);
      } else if (file) {
        let toUpload = file;
        try {
          toUpload = await resizeImageFile(file, 1600, 0.85);
        } catch (e) {
          console.warn("Resize falló; subiendo original:", e);
        }
        fd.append("file", toUpload);
      }

      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "No se pudo subir la imagen");
      return data?.url || null;
    } catch (e) {
      setImageError(e.message || "Error subiendo imagen");
      return null;
    } finally {
      setUploading(false);
    }
  };

  // Submit
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setYoutubeError("");

    if (!session?.user?.id) {
      setError("Sesión no válida. Por favor, inicia sesión nuevamente.");
      signIn(undefined, { callbackUrl: "/admin/crear-sorteo" });
      return;
    }

    const v = validate();
    if (v) { setError(v); return; }

    const prizeFinal = normalizeThousandRule(prizeValueInput);

    const goalFromUx =
      String(participantGoal).trim() === "" && prizeFinal
        ? (minParticipantsUX ?? (POT_CONTRIBUTION_CLIENT ? Math.ceil(prizeFinal / POT_CONTRIBUTION_CLIENT) : null))
        : null;

    const goalInt =
      String(participantGoal).trim() === ""
        ? goalFromUx
        : parseInt(participantGoal, 10);

    // Footer en descripción según modo (sugerida/obligatoria)
    let descriptionFooter = "";
    if (minTicketsPerParticipant > 1) {
      const ruleLabel = minTicketsMandatory ? "Reglas obligatorias" : "Reglas sugeridas";
      const ruleText = minTicketsMandatory
        ? `• Cada participante debe usar al menos ${minTicketsPerParticipant} chance(s).`
        : `• Mínimo de chances por participante: ${minTicketsPerParticipant}`;
      descriptionFooter = `\n\n—\nℹ️ ${ruleLabel}:\n${ruleText}`;
    }

    // ⛔️ Ya no agregamos la categoría a la descripción
    const finalDescription =
      [description.trim(), descriptionFooter]
        .filter(Boolean)
        .join("");

    // INICIO:
    // - Si no hay fecha o si es HOY (AR) => empieza YA (deja que el backend fije "now"): NO enviar startsAt.
    // - Si fecha FUTURA => usar fecha + horario obligatorios y enviar startsAt en UTC.
    let startsAtUtcISO = null;
    if (!startsDate || isArSameDay(startsDate)) {
      startsAtUtcISO = null;
    } else if (isArFutureDay(startsDate)) {
      startsAtUtcISO = arDateTimeToUtcISO(startsDate, startsTime);
    }

    // FIN: opcional
    const endsAtUtcISO = endsAt ? arLocalInputToUtcISO(endsAt) : null;

    setLoading(true);
    try {
      const finalImageUrl = await maybeUploadImage();

      const payload = {
        title: title.trim(),
        description: finalDescription,
        prizeValue: prizeFinal,
        ...(goalInt != null ? { participantGoal: goalInt } : {}),
        ...(finalImageUrl && { imageUrl: finalImageUrl }),
        ...(startsAtUtcISO != null ? { startsAt: startsAtUtcISO } : {}), // solo si hay fecha futura
        ...(endsAtUtcISO && { endsAt: endsAtUtcISO }),
        drawAtDeadline: endMode === "deadline",
        singleParticipantOk: endMode === "deadline" && singleOk,
        ...(category === "Servicios" && serviceArea
          ? { serviceZone: serviceArea.zone, serviceLat: serviceArea.lat, serviceLng: serviceArea.lng, serviceRadiusKm: serviceArea.radiusKm || 10 }
          : {}),
        ...(category && { prizeCategory: category }), // ✅ categoría como metadato
        ...(promo ? { promoCode: promo.code } : {}),
        ...(youtubeUrl.trim() && { youtubeUrl: youtubeUrl.trim() }),
        isPrivate,
        termsAccepted: true,
        minTicketsPerParticipant: Math.max(1, Number(minTicketsPerParticipant)),
        minTicketsIsMandatory: Boolean(minTicketsMandatory),
        inputTimeZone: AR_TZ,
        startInputMode: !startsDate || isArSameDay(startsDate) ? "NOW_AR" : "SCHEDULE_AR",

        // 🚚 Nuevo: envío
        freeShipping: !!freeShipping, // true => "Envío gratis", false => "Acordar entrega"

        // 🔁 Loop
        ...(Number(loopTotal) > 1 ? { loopTotal: Number(loopTotal) } : {}),
      };

      const res = await fetch("/api/raffles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        published.current = true;
        if (draftKey) await deleteDraft(draftKey);
        router.push("/mis-sorteos");
        return;
      }

      if (res.status === 401) {
        setError("No autorizado. Debes iniciar sesión.");
        signIn(undefined, { callbackUrl: "/admin/crear-sorteo" });
        return;
      }

      setError(data?.error || data?.message || "Error al crear el sorteo");
    } catch (err) {
      console.error("Error creating raffle:", err);
      setError("Error de conexión. Verifica tu red e inténtalo de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const onChangePrize = (e) => setPrizeValueInput(onlyDigits(e.target.value));
  const onChangeGoal = (e) => setParticipantGoal(onlyDigits(e.target.value));

  const videoError = youtubeUrl.trim() ? parseVideoUrl(youtubeUrl.trim())?.error || "" : "";
  const canSubmit =
    !!title.trim() &&
    !!description.trim() &&
    termsAccepted &&
    !!normalizeThousandRule(prizeValueInput) &&
    !uploading &&
    !videoError &&
    (!startsDate || isArSameDay(startsDate) || (isArFutureDay(startsDate) && !!startsTime));

  const disabledReason = !normalizeThousandRule(prizeValueInput)
    ? "Ingresá un valor de premio válido"
    : !title.trim()
    ? "Completá el título"
    : !description.trim()
    ? "Completá la descripción"
    : !termsAccepted
    ? "Aceptá los términos y condiciones"
    : (startsDate && isArFutureDay(startsDate) && !startsTime)
    ? "Elegí el horario de inicio para la fecha futura"
    : uploading
    ? "Esperá a que termine la subida de imagen"
    : videoError
    ? `arreglar el link del video (${videoError})`
    : "";

  const DESC_MAX = 600;

  const minTicketsProb = useMemo(() => {
    if (!minTicketsPerParticipant || !totalParticipantsEstimado) return null;
    return probabilityPct(minTicketsPerParticipant, totalParticipantsEstimado);
  }, [minTicketsPerParticipant, totalParticipantsEstimado]);

  const incMin = () => setMinTickets((v) => Math.min(maxMinTickets, v + 1));
  const decMin = () => setMinTickets((v) => Math.max(1, v - 1));

  return isAuthLoading ? (
    <div className="min-h-screen bg-app app-glow flex items-center justify-center p-4">
      <div className="text-center">
        <div className="relative mb-6">
          <div className="w-16 h-16 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-12 h-12 border-4 border-orange-400 border-t-transparent rounded-full animate-spin-reverse"></div>
          </div>
        </div>
        <h2 className="text-xl font-semibold text-fg mb-2">Verificando sesión</h2>
        <p className="text-muted">Preparando el panel de creación de sorteos...</p>
      </div>
    </div>
  ) : (
    <div className="min-h-screen bg-app app-glow text-fg">
      <TermsModal open={termsOpen} onClose={() => setTermsOpen(false)} />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-card backdrop-blur-sm border border-line rounded-2xl overflow-hidden shadow-2xl">
          {/* Header */}
          <div className="relative p-8 bg-card border-b border-line">
            <div className="absolute inset-0 bg-gradient-to-r from-orange-500/5 to-transparent pointer-events-none"></div>
            <div className="relative">
              <div className="flex items-center mb-4">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                </div>
                <h1 className="text-2xl font-bold text-fg">Crear Nuevo Sorteo</h1>
              </div>
              <p className="text-muted mb-4 max-w-2xl">
                Completá los datos. El inicio se fija automáticamente si el sorteo empieza hoy; si lo programás para otro día, podrás elegir el horario.
              </p>
              <div className="flex items-center bg-hover border border-line rounded-lg p-3">
                <div className="w-2 h-2 bg-green-500 rounded-full mr-2"></div>
                <span className="text-fg font-medium">Sesión: </span>
                <span className="text-orange-600 dark:text-orange-400 ml-2">{session?.user?.name || "Usuario"}</span>
                {session?.user?.role && (
                  <span className="ml-3 px-2 py-0.5 bg-orange-500/20 text-orange-700 dark:text-orange-300 text-xs rounded-full">
                    {String(session.user.role).toLowerCase()}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="p-8">
            {/* Mensaje de error */}
            {error && (
              <div className="mb-6 p-5 bg-red-500/15 border border-red-800 rounded-xl">
                <div className="flex items-start">
                  <svg className="h-5 w-5 text-red-600 dark:text-red-400 mt-0.5 mr-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1H9z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <div>
                    <h3 className="text-lg font-medium text-red-800 dark:text-red-200">Error al crear sorteo</h3>
                    <div className="mt-2 text-red-700 dark:text-red-300">
                      <p>{error}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {draftRestored && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky-500/10 ring-1 ring-sky-500/30 px-4 py-3 text-sm text-sky-900 dark:text-sky-100">
                <span>
                  💾 Recuperamos lo que estabas cargando ({new Date(draftRestored).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}).
                </span>
                <button type="button" onClick={discardDraft} className="font-semibold underline hover:no-underline">
                  Empezar de cero
                </button>
              </div>
            )}
            {!draftRestored && hasContent && (
              <p className="-mt-2 mb-4 text-xs text-subtle">💾 Se guarda solo mientras cargás: si se refresca la página, no perdés nada.</p>
            )}
            <form onSubmit={handleSubmit} className="space-y-7">
              {/* Título */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-medium text-fg">
                    Título del Sorteo <span className="text-orange-600 dark:text-orange-400">*</span>
                  </label>
                  <span className="text-xs text-muted">{title.length}/100</span>
                </div>
                <input
                  type="text"
                  className="w-full bg-hover border border-line rounded-xl px-4 py-3.5 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 text-fg placeholder:text-subtle"
                  placeholder="Ej: iPhone 15 Pro Max"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={() => setTitle((t) => titleCase(t))}
                  disabled={loading}
                  maxLength={100}
                  required
                  title={!title.trim() ? "Completá el título" : undefined}
                />
              </div>

              {/* Imagen: un solo cuadro (clic, soltar, pegar) y encuadre arrastrando */}
              <div>
                <ImageFramer
                  aspect={4 / 3}
                  maxWidthClass="max-w-lg"
                  hint="Este recuadro tiene la forma exacta con la que se ve en el inicio, en Sorteos y en la página del sorteo."
                  key={framerKey}
                  initialFile={initialImage}
                  disabled={loading}
                  onChange={(f) => {
                    setFile(f || null);
                    setCroppedDataUrl("");
                  }}
                />
                {imageError && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{imageError}</p>}
                {uploading && <p className="mt-2 text-xs text-muted">Subiendo y optimizando imagen…</p>}
              </div>

              {/* Descripción */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-medium text-fg">
                    Descripción <span className="text-orange-600 dark:text-orange-400">*</span>
                  </label>
                  <span className="text-xs text-muted">{description.length}/{DESC_MAX}</span>
                </div>
                <textarea
                  className={`w-full bg-hover border ${description.trim() ? "border-line" : "border-amber-600"} rounded-xl px-4 py-3.5 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 text-fg placeholder:text-subtle min-h-[140px]`}
                  placeholder="Describe el premio y las condiciones del sorteo..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={loading}
                  maxLength={DESC_MAX}
                  required
                  title={!description.trim() ? "Completá la descripción" : undefined}
                />
              </div>

              {/* Premio / objetivo / visibilidad */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">
                    Quiero recibir <span className="text-orange-600 dark:text-orange-400">*</span>
                    <Tip>Es lo que vale tu premio. Con ese número calculamos cuántas chances hacen falta para cubrirlo.</Tip>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className="w-full bg-hover border border-line rounded-xl px-4 py-3.5 focus:ring-2 focus:ring-orange-500 focus:border-orange-500 text-fg placeholder:text-subtle"
                    placeholder="Ej: 500 (se interpreta $500.000) o 1000 literal"
                    value={prizeValueInput}
                    onChange={onChangePrize}
                    disabled={loading}
                    required
                    title={!prizeValueNormalized ? "Ingresá el valor del premio" : undefined}
                  />
                  <p className="text-xs text-muted mt-1">
                    Valor del premio: {moneyFmt.format(prizeValueNormalized || 0)}
                  </p>
                </div>

                {/* Tickets: se calculan solos con el valor del premio. Solo se puede AMPLIAR (nunca bajar del mínimo). */}
                <div>
                  <span className="block text-sm font-medium text-fg mb-2">
                    Chances del sorteo
                    <Tip expr="guino">Los calculamos solos con lo que querés recibir. Si querés que entre más gente, podés ampliarlos: el sorteo tarda un poco más en completarse.</Tip>
                  </span>
                  <label className="flex h-[52px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-hover px-4">
                    <input
                      type="checkbox"
                      checked={extraOn}
                      onChange={(e) => {
                        setExtraOn(e.target.checked);
                        if (!e.target.checked) setExtraTickets(0);
                        else if (!extraTickets) setExtraTickets(5);
                      }}
                      className="h-4 w-4 accent-orange-500"
                      disabled={loading}
                    />
                    <span className="text-sm text-fg">Ampliar la cantidad de chances</span>
                  </label>
                  {extraOn ? (
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExtraTickets((n) => Math.max(1, n - 1))}
                        className="h-10 w-10 rounded-xl bg-hover text-lg font-bold ring-1 ring-line"
                        aria-label="Menos chances extra"
                      >
                        −
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={extraTickets}
                        onChange={(e) => setExtraTickets(Math.max(0, Math.min(10000, parseInt(e.target.value.replace(/\D/g, "") || "0", 10))))}
                        className="h-10 w-20 rounded-xl border border-line bg-hover text-center font-bold text-fg"
                        aria-label="Tickets extra"
                      />
                      <button
                        type="button"
                        onClick={() => setExtraTickets((n) => Math.min(10000, n + 1))}
                        className="h-10 w-10 rounded-xl bg-hover text-lg font-bold ring-1 ring-line"
                        aria-label="Más chances extra"
                      >
                        +
                      </button>
                      <span className="text-sm text-muted">chances extra</span>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-muted">Se calculan solos para cubrir tu premio.</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Visibilidad<Tip align="right">“No listado”: no aparece en Sorteos, solo entra quien tenga el link o el QR.</Tip></label>
                  <div className="flex items-center h-[52px] bg-hover border border-line rounded-xl px-4">
                    <input
                      id="isPrivate"
                      type="checkbox"
                      checked={isPrivate}
                      onChange={(e) => setIsPrivate(e.target.checked)}
                      className="h-4 w-4 text-orange-600 rounded border-line"
                      disabled={loading}
                    />
                    <label htmlFor="isPrivate" className="ml-3 text-sm text-muted">
                      No listado (acceso por link)
                    </label>
                  </div>
                  <p className="text-xs text-muted mt-2">
                    {isPrivate
                      ? "No aparecerá en 'Explorar'; cualquiera con el link podrá verlo."
                      : "Se solicitará aprobación de un admin para aparecer públicamente en 'Explorar'."}
                  </p>
                </div>
              </div>

              {/* Categoría + mínimo de tickets */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Categoría</label>
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      if (e.target.value === "Servicios") setFreeShipping(false);
                    }}
                    className="w-full bg-hover border border-line rounded-xl px-4 py-3.5 text-fg"
                    disabled={loading}
                  >
                    {[
                      { value: "", label: "Sin categoría" },
                      { value: "Tecnología", label: "Tecnología" },
                      { value: "Electrodomésticos", label: "Electrodomésticos" },
                      { value: "Hogar y Deco", label: "Hogar y Deco" },
                      { value: "Moda y Accesorios", label: "Moda y Accesorios" },
                      { value: "Deportes", label: "Deportes" },
                      { value: "Gaming", label: "Gaming" },
                      { value: "Servicios", label: "Servicios (foto y video, belleza, clases…)" },
                      { value: "Entradas y eventos", label: "Entradas a shows y eventos" },
                      { value: "Producciones audiovisuales", label: "Producciones audiovisuales" },
                      { value: "Otros", label: "Otros" },
                    ].map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-muted mt-2">
                    La categoría se guarda como metadato (<b>no</b> se agrega a la descripción).
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 gap-4">
                    <label className="block text-sm font-medium text-fg">
                      Chances sugeridas por participante
                      <Tip>Opcional. Cuántas chances te gustaría que use cada persona (1 ticket = 5 chances). Si lo hacés obligatorio, nadie entra con menos.</Tip>
                    </label>
                    <div className="flex items-center gap-3">
                      <label htmlFor="minTicketsMandatory" className="text-xs text-muted whitespace-nowrap">
                        Hacer obligatorio
                      </label>
                      <input
                        id="minTicketsMandatory"
                        type="checkbox"
                        checked={minTicketsMandatory}
                        onChange={(e) => setMinTicketsMandatory(e.target.checked)}
                        className="h-4 w-4 text-orange-600 rounded border-line"
                        disabled={loading}
                      />
                    </div>
                  </div>

                  {/* Stepper */}
                  <div className="inline-flex items-center bg-hover border border-line rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={decMin}
                      disabled={loading || minTicketsPerParticipant <= 1}
                      aria-label="Disminuir"
                      className="px-4 py-3.5 hover:bg-hover disabled:opacity-50"
                    >
                      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor"><path d="M5 12h14"></path></svg>
                    </button>

                    <div className="min-w-[64px] text-center px-3 py-3.5 font-semibold text-fg select-none">
                      {minTicketsPerParticipant}
                    </div>

                    <button
                      type="button"
                      onClick={incMin}
                      disabled={loading || minTicketsPerParticipant >= maxMinTickets}
                      aria-label="Aumentar"
                      className="px-4 py-3.5 hover:bg-hover disabled:opacity-50"
                    >
                      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor"><path d="M12 5v14M5 12h14"></path></svg>
                    </button>
                  </div>

                  <div className="mt-2 text-xs text-muted">
                    Máxima por usuario: <b className="text-muted">{maxMinTickets}</b> {maxMinTickets <= 1 ? "" : "(para asegurar al menos 2 participantes)"}
                    {minTicketsMandatory ? (
                      <div className="mt-1 text-orange-700 dark:text-orange-300">Esta regla será obligatoria.</div>
                    ) : (
                      <div className="mt-1">Esta regla será una sugerencia.</div>
                    )}
                  </div>

                  {minTicketsProb != null && totalParticipantsEstimado != null && (
                    <p className="text-xs text-muted mt-2">
                      Con <b>{minTicketsPerParticipant} chance(s)</b> y ~<b>{totalParticipantsEstimado}</b> participantes, tu prob. ≈{" "}
                      <b>{minTicketsProb.toFixed(1)}%</b>
                    </p>
                  )}
                </div>
              </div>

              {/* 🚚 Envío / Entrega (un servicio no se envía: se coordina con el ganador) */}
              {category === "Servicios" ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-line bg-hover px-4 py-3 text-sm">
                    <b>🤝 Servicio:</b> día y hora se coordinan con el ganador. En la descripción contá cuánto dura y hasta cuándo se puede usar.
                  </div>
                  <ServiceZonePicker value={serviceArea} onChange={setServiceArea} disabled={loading} />
                </div>
              ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-fg mb-2">Entrega del premio<Tip>Elegí si el envío corre por tu cuenta o lo acordás con el ganador. Se muestra en el sorteo.</Tip></label>
                  <div className="inline-flex bg-hover border border-line rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setFreeShipping(true)}
                      className={`px-4 py-3.5 text-sm ${freeShipping ? "bg-orange-600 text-white" : "text-fg hover:bg-hover"}`}
                      aria-pressed={freeShipping}
                    >
                      Envío gratis
                    </button>
                    <button
                      type="button"
                      onClick={() => setFreeShipping(false)}
                      className={`px-4 py-3.5 text-sm ${!freeShipping ? "bg-orange-600 text-white" : "text-fg hover:bg-hover"}`}
                      aria-pressed={!freeShipping}
                    >
                      Acordar entrega
                    </button>
                  </div>
                  <p className="text-xs text-muted mt-2">
                    Esta preferencia se guarda como metadato del sorteo.
                  </p>
                </div>
              </div>
              )}

              {/* 🔁 Sorteo en loop */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-fg mb-2">Repetir el sorteo<Tip expr="festejo">Ideal si tenés varias unidades o un servicio: cuando sale un ganador, se abre solo otro sorteo igual.</Tip></label>
                  <select
                    value={loopTotal}
                    onChange={(e) => setLoopTotal(Number(e.target.value))}
                    className="w-full md:w-64 bg-hover border border-line rounded-xl px-4 py-3.5 text-fg"
                  >
                    <option value={1}>No, un solo sorteo</option>
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>
                        Sí, {n} vueltas en total
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-muted mt-2">
                    Ideal para servicios. Cada vez que se completa el cupo y sale el ganador, se abre solo otro sorteo igual,
                    hasta llegar a la cantidad elegida. Cada vuelta tiene su ganador y su entrega por separado.
                  </p>
                </div>
              </div>

              {/* Código amigo */}
              <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 space-y-2">
                <label className="block text-sm font-medium text-fg">¿Tenés un código amigo?<Tip expr="guino">Si te pasaron un código, cambia cuánto de cada chance va a tu premio. Si no tenés, dejalo vacío.</Tip></label>
                {promo ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-lg bg-emerald-600/20 border border-emerald-400/40 px-3 py-1.5 text-emerald-800 dark:text-emerald-200 text-sm font-semibold">
                      ✓ {promo.code}
                    </span>
                    <span className="text-sm text-amber-900 dark:text-amber-100">{promo.text}</span>
                    <button type="button" onClick={() => setPromo(null)} className="text-xs text-muted underline">Quitar</button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="Ej. LANZAMIENTO"
                      className="flex-1 min-w-0 rounded-lg bg-hover border border-line px-3 py-2 text-fg uppercase"
                    />
                    <button
                      type="button"
                      onClick={applyPromo}
                      disabled={!promoInput.trim() || promoBusy}
                      className="shrink-0 rounded-lg bg-amber-500 hover:bg-amber-600 px-4 py-2 font-semibold text-slate-900 disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed"
                    >
                      {promoBusy ? "…" : "Aplicar"}
                    </button>
                  </div>
                )}
                {promoMsg && <p className="text-xs text-red-700 dark:text-red-300">{promoMsg}</p>}
              </div>

              {/* INICIO: ahora o programado */}
              <div>
                <label className="block text-sm font-medium text-fg mb-2">Inicio<Tip>“Iniciar ahora” arranca apenas un admin lo aprueba. “Programado” arranca el día y hora que elijas.</Tip></label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { v: "now", t: "▶️ Iniciar ahora", d: "Arranca apenas se aprueba" },
                    { v: "scheduled", t: "🗓 Programado", d: "Elegís día y hora" },
                  ].map((o) => (
                    <button
                      key={o.v}
                      type="button"
                      onClick={() => {
                        setStartMode(o.v);
                        if (o.v === "now") {
                          setStartsDate("");
                          setStartsTime("");
                        }
                      }}
                      className={`rounded-xl border px-4 py-3 text-left transition ${
                        startMode === o.v
                          ? "border-orange-500 bg-orange-500/15 text-fg"
                          : "border-line bg-hover text-muted hover:bg-hover"
                      }`}
                    >
                      <div className="font-semibold">{o.t}</div>
                      <div className="text-xs opacity-80">{o.d}</div>
                    </button>
                  ))}
                </div>
              </div>

              {startMode === "scheduled" && (
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Día y hora de inicio</label>
                  <DateTimePicker
                    value={startsDate && startsTime ? `${startsDate}T${startsTime}` : ""}
                    onChange={(v) => {
                      const [d, t] = v ? v.split("T") : ["", ""];
                      setStartsDate(d);
                      setStartsTime(t);
                    }}
                    min={tomorrowArStr}
                    disabled={loading}
                    placeholder="Tocá para elegir cuándo arranca"
                  />
                  <p className="text-xs text-muted mt-2">Desde mañana en adelante. Si querés que arranque hoy, elegí “Iniciar ahora”.</p>
                </div>
              )}

              {/* FIN: al completar el cupo o fecha límite ("me arriesgo") */}
              <div>
                <label className="block text-sm font-medium text-fg mb-2">¿Cuándo se sortea?<Tip expr="sorpresa">“Al completar el cupo” es lo seguro. “En una fecha” se sortea a esa hora aunque falten chances: cobrás lo recaudado y el premio va completo.</Tip></label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { v: "full", t: "🎯 Al completar el cupo", d: "Seguro: se sortea cuando se llena" },
                    { v: "deadline", t: "⏱ En una fecha", d: "Me arriesgo: se sortea aunque no se llene" },
                  ].map((o) => (
                    <button
                      key={o.v}
                      type="button"
                      onClick={() => {
                        setEndMode(o.v);
                        if (o.v === "full") setEndsAt("");
                      }}
                      className={`rounded-xl border px-4 py-3 text-left transition ${
                        endMode === o.v ? "border-orange-500 bg-orange-500/15 text-fg" : "border-line bg-hover text-muted hover:bg-hover"
                      }`}
                    >
                      <div className="font-semibold">{o.t}</div>
                      <div className="text-xs opacity-80">{o.d}</div>
                    </button>
                  ))}
                </div>
              </div>

              {endMode === "deadline" && (
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Día y hora del sorteo</label>
                  <DateTimePicker
                    value={endsAt}
                    onChange={setEndsAt}
                    min={startMode === "scheduled" && startsDate && startsTime ? `${startsDate}T${startsTime}` : minEndInputAR}
                    disabled={loading}
                    placeholder="Tocá para elegir cuándo se sortea"
                  />
                  <div className="mt-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-fg">
                    <b>Te arriesgás:</b> si a esa hora no se completó el cupo, se sortea igual con los que haya (mínimo 2) y
                    cobrás solo lo recaudado, aunque no
                    cubra el valor del premio. El premio se entrega completo igual. Si no participa nadie, se cancela.
                  </div>
                  <label className="mt-2 flex items-start gap-3 rounded-xl border border-line bg-hover px-4 py-3 text-sm cursor-pointer">
                    <input type="checkbox" checked={singleOk} onChange={(e) => setSingleOk(e.target.checked)} className="mt-0.5 h-4 w-4 accent-orange-500" disabled={loading} />
                    <span>
                      <b>Si participa una sola persona, le entrego el premio igual.</b>
                      <span className="block text-xs text-muted">Si no lo marcás y participa una sola, el sorteo se cancela y recupera sus tickets.</span>
                    </span>
                  </label>
                </div>
              )}

              {/* Video promocional (YouTube, Instagram, TikTok o Facebook) */}
              <VideoLinkField
                value={youtubeUrl}
                onChange={(v) => {
                  setYoutubeUrl(v);
                  setYoutubeError("");
                }}
                disabled={loading}
              />

              {/* Términos */}
              <div className="flex items-start gap-3">
                <input
                  id="termsAccepted"
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-1 h-4 w-4 text-orange-600 rounded border-line"
                  disabled={loading}
                />
                <label htmlFor="termsAccepted" className="text-sm text-muted">
                  Acepto los{" "}
                  <button
                    type="button"
                    className="text-orange-600 dark:text-orange-400 hover:underline"
                    onClick={() => setTermsOpen(true)}
                  >
                    términos y condiciones
                  </button>{" "}
                  del sorteo.
                </label>
              </div>

              {/* Lo que falta o el error, justo arriba del botón (se ve también en el celu) */}
              {(error || (!canSubmit && disabledReason)) && (
                <div
                  role="alert"
                  className={`rounded-xl px-4 py-3 text-sm ${
                    error
                      ? "border border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300"
                      : "border border-amber-500/40 bg-amber-500/10 text-fg"
                  }`}
                >
                  {error ? <>⚠️ {error}</> : <>Para publicar falta: <b>{disabledReason}</b>.</>}
                </div>
              )}

              {/* Botones */}
              <div className="flex flex-col sm:flex-row gap-4 pt-6 border-t border-line">
                <button
                  type="submit"
                  disabled={loading || !canSubmit}
                  className="group flex-1 px-6 py-3.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl font-medium hover:from-orange-600 hover:to-orange-700 focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 focus:ring-offset-[var(--app-bg)] disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed transition-all"
                  title={!canSubmit ? disabledReason : undefined}
                >
                  {loading ? "Creando sorteo..." : "Crear Sorteo"}
                  {!canSubmit && (
                    <span className="ml-2 text-xs opacity-80 hidden sm:inline">
                      — {disabledReason}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => router.push("/mis-sorteos")}
                  disabled={loading}
                  className="px-6 py-3.5 border border-line text-muted rounded-xl font-medium hover:bg-hover focus:ring-2 focus:ring-fg/20 focus:ring-offset-2 focus:ring-offset-[var(--app-bg)] disabled:bg-hover disabled:cursor-not-allowed transition-all"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTitle("");
                    setDescription("");
                    setPrizeValueInput("");
                    setParticipantGoal("");
                    setExtraOn(false);
                    setExtraTickets(0);
                    setStartsDate("");
                    setStartsTime("");
                    setEndsAt("");
                    setFile(null);
                    setPreview("");
                    setCroppedDataUrl("");
                    setError("");
                    setIsPrivate(false);
                    setTermsAccepted(false);
                    setCategory("");
                    setMinTickets(1);
                    setMinTicketsMandatory(false);
                    setImageError("");
                    setYoutubeUrl("");
                    setYoutubeError("");
                    setFreeShipping(false);
                  }}
                  disabled={loading}
                  className="px-4 py-3.5 text-muted hover:text-fg hover:bg-hover rounded-xl transition-all"
                  title="Limpiar formulario"
                >
                  Limpiar
                </button>
              </div>
            </form>
          </div>

          {/* Tips */}
          <div className="px-8 pb-6 bg-card border-t border-line">
            <div className="flex items-start p-4 bg-hover rounded-xl border border-line">
              <div className="flex-shrink-0 mt-0.5">
                <svg className="h-5 w-5 text-orange-600 dark:text-orange-400" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                    clipRule="evenodd"
                  />
                </svg>
              </div>
              <div className="ml-3 flex-1">
                <p className="text-sm font-medium text-orange-800 dark:text-orange-200">Consejos para sorteos exitosos</p>
                <ul className="mt-1 text-sm text-muted space-y-1">
                  <li className="flex items-start">
                    <span className="h-1.5 w-1.5 bg-orange-400 rounded-full mt-1.5 mr-2 flex-shrink-0"></span>
                    <span>Usá títulos claros y una buena imagen del premio. Podés recortarla en 1:1, 4:3 o 16:9.</span>
                  </li>
                  <li className="flex items-start">
                    <span className="h-1.5 w-1.5 bg-orange-400 rounded-full mt-1.5 mr-2 flex-shrink-0"></span>
                    <span>Podés escribir 1 y se interpreta $1.000; 10 → $10.000, etc.</span>
                  </li>
                  <li className="flex items-start">
                    <span className="h-1.5 w-1.5 bg-orange-400 rounded-full mt-1.5 mr-2 flex-shrink-0"></span>
                    <span>Si dejás vacío el inicio o elegís “hoy”, el sorteo comienza al crear. Para programar, elegí un día futuro y horario.</span>
                  </li>
                  <li className="flex items-start">
                    <span className="h-1.5 w-1.5 bg-orange-400 rounded-full mt-1.5 mr-2 flex-shrink-0"></span>
                    <span>Los horarios/fechas se interpretan en {tzBadge()} y se guardan en UTC para evitar errores.</span>
                  </li>
                  <li className="flex items-start">
                    <span className="h-1.5 w-1.5 bg-orange-400 rounded-full mt-1.5 mr-2 flex-shrink-0"></span>
                    <span>Para videos, usá enlace <b>Oculto</b> (no Privado) para que se pueda reproducir acá.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
          {/* /Tips */}
        </div>
      </div>
    </div>
  );
}

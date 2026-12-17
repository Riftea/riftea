// src/app/admin/raffles/[id]/page.js
"use client";

import Tip from "@/components/tikito/Tip";
import VideoLinkField from "@/components/ui/VideoLinkField";
import { parseVideoUrl } from "@/lib/video-embed";
import { titleCase } from "@/lib/title-case";
import { stripAutoLines } from "@/lib/description";
import ImageFramer from "@/components/ui/ImageFramer";
import DateTimePicker from "@/components/ui/DateTimePicker";
import { ServiceZonePicker } from "@/components/ui/ServiceZone";
import { useEffect, useMemo, useState, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import NextImage from "next/image";
import { useSession } from "next-auth/react";
import useRaffleConfig from "@/hooks/useRaffleConfig";

/* =======================
   Helpers
   ======================= */

function onlyDigits(s = "") {
  return String(s).replace(/[^\d]/g, "");
}
function parseIntOrNull(v) {
  if (v === "" || v == null) return null;
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? n : null;
}
// Regla en miles: 1 → 1000, 10 → 10000; ≥1000 literal
function normalizeThousandRule(raw) {
  const clean = onlyDigits(raw);
  if (!clean) return null;
  const n = parseInt(clean, 10);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1000 ? n * 1000 : n;
}
function toLocalDateTimeInputValue(d) {
  if (!d) return "";
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return "";
  const pad = (x) => String(x).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(
    dt.getDate()
  )}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

const nowArInput = () => toLocalDateTimeInputValue(new Date());

// Probabilidad aprox.: 1 - ((N-1)/N)^k
function probabilityPct(k, total) {
  const kk = parseIntOrNull(k);
  const tt = parseIntOrNull(total);
  if (!kk || !tt || kk <= 0 || tt <= 0) return null;
  const p = 1 - Math.pow((tt - 1) / tt, kk);
  return Math.max(0, Math.min(1, p)) * 100;
}

// Resize en el browser → WebP (post-crop para asegurar tamaño razonable)
async function resizeImageFile(file, maxW = 1600, quality = 0.85) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bitmap.width);
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, w, h);
  let blob = await new Promise((r) => canvas.toBlob(r, "image/webp", quality));
  if (!blob) {
    blob = await new Promise((r) =>
      canvas.toBlob(r, file.type || "image/jpeg", 0.9)
    );
  }
  const name = (file.name || "upload").replace(/\.\w+$/, ".webp");
  return new File([blob], name, { type: blob.type });
}

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/jpg", "image/avif"];
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

// Aporte al pozo por ticket (UX); el server usa su propia constante

/* =======================
   Parser/Rebuilder de reglas en descripción
   ======================= */

// Extrae (si existiera) el bloque de reglas del final y devuelve:
// { cleanDescription, min, mandatory }
function parseRulesFromDescription(desc = "") {
  let clean = String(desc || "");
  let min = 1;
  let mandatory = false;

  // Dos variantes: Sugeridas u Obligatorias
  const reMandatory = /\n?—\nℹ️ Reglas obligatorias:\s*\n• Cada participante debe comprar al menos (\d+)\s*(?:ticket|chance)\(s\)\.\s*$/m;
  const reSuggested = /\n?—\nℹ️ Reglas sugeridas:\s*\n• Mínimo de (?:tickets|chances) por participante:\s*(\d+)\s*$/m;

  const m1 = clean.match(reMandatory);
  const m2 = clean.match(reSuggested);

  if (m1) {
    mandatory = true;
    min = Math.max(1, parseInt(m1[1], 10));
    clean = clean.replace(reMandatory, "").trim();
  } else if (m2) {
    mandatory = false;
    min = Math.max(1, parseInt(m2[1], 10));
    clean = clean.replace(reSuggested, "").trim();
  }

  return { cleanDescription: clean, minTickets: min, mandatory };
}

// Solo agrega el bloque de reglas (no categoría)
function buildRulesFooter(minTicketsPerParticipant, minTicketsIsMandatory) {
  if (!(Number(minTicketsPerParticipant) > 1)) return "";
  const ruleLabel = minTicketsIsMandatory ? "Reglas obligatorias" : "Reglas sugeridas";
  const ruleText = minTicketsIsMandatory
    ? `• Cada participante debe usar al menos ${minTicketsPerParticipant} chance(s).`
    : `• Mínimo de chances por participante: ${minTicketsPerParticipant}`;
  return `\n\n—\nℹ️ ${ruleLabel}:\n${ruleText}`;
}

/* =======================
   Page
   ======================= */

export default function AdminRaffleEditPage() {
  const { potContributionPerTicket: POT_CONTRIBUTION_CLIENT } = useRaffleConfig();
  const router = useRouter();
  const { id } = useParams();

  // Sesión (para habilitar edición libre a SUPERADMIN)
  const { data: session } = useSession();
  const role = String(session?.user?.role || "").toUpperCase();
  const isSuperAdmin = role === "SUPERADMIN";

  // ----- estado base
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Datos del sorteo
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [listingLocked, setListingLocked] = useState(false); // un admin lo dejó sin listar
  const [listingLockedNote, setListingLockedNote] = useState("");

  const [prizeValueInput, setPrizeValueInput] = useState("");
  const [participantGoal, setParticipantGoal] = useState("");
  // Igual que al crear: los tickets salen del valor del premio; solo se pueden ampliar
  const [extraOn, setExtraOn] = useState(false);
  const [extraTickets, setExtraTickets] = useState(0);
  const [loadedMax, setLoadedMax] = useState(null); // cupo guardado, para arrancar con los extras que ya tenía
  const extrasInit = useRef(false);

  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  // Media/Metadatos
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [freeShipping, setFreeShipping] = useState(false);
  const [serviceArea, setServiceArea] = useState(null); // 📍 Servicios: { zone, lat, lng, radiusKm }

  // Imagen
  const [currentImageUrl, setCurrentImageUrl] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState("");


  // Reglas: mínimo tickets + obligatoriedad
  const [minTicketsPerParticipant, setMinTickets] = useState(1);
  const [minTicketsMandatory, setMinTicketsMandatory] = useState(false);

  // Estado anterior para restricciones (derivado de la descripción y del sorteo actual)
  const [prevMinTickets, setPrevMinTickets] = useState(1);
  const [prevMandatory, setPrevMandatory] = useState(false);
  const [participantsCount, setParticipantsCount] = useState(0);

  // UI
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  // Fmt money
  const moneyFmt = useMemo(
    () =>
      new Intl.NumberFormat("es-AR", {
        style: "currency",
        currency: "ARS",
        maximumFractionDigits: 0,
      }),
    []
  );

  // -------- Derivados
  const prizeValueNormalized = useMemo(
    () => normalizeThousandRule(prizeValueInput),
    [prizeValueInput]
  );

  // Tickets totales necesarios para cubrir el premio (para cálculo UX)
  const totalTicketsNeeded = useMemo(() => {
    if (!prizeValueNormalized || !POT_CONTRIBUTION_CLIENT) return null;
    return Math.ceil(prizeValueNormalized / POT_CONTRIBUTION_CLIENT);
  }, [prizeValueNormalized, POT_CONTRIBUTION_CLIENT]);

  // Mínimo de participantes UX considerando obligatoriedad (coherente con "crear")
  const minParticipantsUX = useMemo(() => {
    if (!totalTicketsNeeded) return null;
    const m = Math.max(1, Number(minTicketsPerParticipant || 1));
    return Math.ceil(totalTicketsNeeded / (minTicketsMandatory ? m : 1));
  }, [totalTicketsNeeded, minTicketsPerParticipant, minTicketsMandatory]);

  // Al cargar: si el cupo guardado supera el mínimo, la diferencia son los "tickets extra"
  useEffect(() => {
    if (extrasInit.current || !loaded || !minParticipantsUX) return;
    extrasInit.current = true;
    const diff = (loadedMax || 0) - minParticipantsUX;
    if (diff > 0) {
      setExtraOn(true);
      setExtraTickets(diff);
    }
  }, [loaded, minParticipantsUX, loadedMax]);

  // Cupo = mínimo + extras (si no amplía, vacío → se usa el mínimo)
  useEffect(() => {
    if (!extrasInit.current) return;
    if (extraOn && extraTickets > 0 && minParticipantsUX) setParticipantGoal(String(minParticipantsUX + extraTickets));
    else setParticipantGoal("");
  }, [extraOn, extraTickets, minParticipantsUX]);

  // Estimación de total de tickets/participantes en juego: objetivo si lo hay, si no el mínimo requerido
  const totalParticipantsEstimado = useMemo(() => {
    const explicit = parseIntOrNull(participantGoal);
    if (explicit && explicit > 0) return explicit;
    return minParticipantsUX || null;
  }, [participantGoal, minParticipantsUX]);

  // Tope del stepper: floor(totalEstimado / 2) para que siempre haya ≥2 participantes
  const maxMinTickets = useMemo(() => {
    if (!totalParticipantsEstimado) return 1;
    return Math.max(1, Math.floor(totalParticipantsEstimado / 2));
  }, [totalParticipantsEstimado]);

  useEffect(() => {
    setMinTickets((v) => Math.min(Math.max(1, v), maxMinTickets));
  }, [maxMinTickets]);

  // Preview de archivo
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // -------- Carga inicial (usa /api/raffles/[id])
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoadError("");
      try {
        const res = await fetch(`/api/raffles/${id}`, { credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || data?.message || "No se pudo cargar el sorteo");
        const r = data?.raffle || data;

        if (!mounted) return;

        // Parsear reglas desde la descripción (fallback)
        const parsed = parseRulesFromDescription(r.description || "");

        // Preferir valores de DB para reglas si existen
        const dbMin = Number.isFinite(r.minTicketsPerParticipant) && r.minTicketsPerParticipant > 0
          ? r.minTicketsPerParticipant
          : null;
        const dbMandatory = typeof r.minTicketsIsMandatory === "boolean"
          ? r.minTicketsIsMandatory
          : null;

        setTitle(r.title || "");
        setDescription(stripAutoLines(parsed.cleanDescription));
        setCategory(r.prizeCategory || "");
        setIsPrivate(!!r.isPrivate);
        setListingLocked(!!r.listingLocked);
        setListingLockedNote(r.listingLockedNote || "");

        setPrizeValueInput(String(r.prizeValue ?? ""));
        // En edición, "Objetivo" lo tomamos de maxParticipants si está.
        setParticipantGoal(String(r.maxParticipants ?? ""));
        setLoadedMax(r.maxParticipants ?? null);

        setStartsAt(toLocalDateTimeInputValue(r.startsAt));
        setEndsAt(toLocalDateTimeInputValue(r.endsAt));

        setCurrentImageUrl(r.imageUrl || "");

        // Media / Metadatos
        setYoutubeUrl(r.youtubeUrl || "");
        setFreeShipping(!!r.freeShipping);
        setServiceArea(r.serviceArea ? { zone: r.serviceArea.zone, lat: r.serviceArea.lat, lng: r.serviceArea.lng, radiusKm: r.serviceArea.radiusKm } : null);

        // Estado/Reglas previas (para restricciones)
        const pCount = (r?._count?.participations ?? 0) + (r?._count?.tickets ?? 0);
        setParticipantsCount(pCount);

        const derivedMin = dbMin ?? (parsed.minTickets || 1);
        const derivedMandatory = dbMandatory ?? Boolean(parsed.mandatory);

        setPrevMinTickets(derivedMin);
        setPrevMandatory(derivedMandatory);

        // Valores iniciales del stepper/toggle
        setMinTickets(derivedMin);
        setMinTicketsMandatory(derivedMandatory);

        setLoaded(true);
      } catch (e) {
        if (!mounted) return;
        setLoadError(e.message || "Error cargando el sorteo");
      }
    })();
    return () => {
      mounted = false;
    };
  }, [id]);

  // -------- Validaciones
  const validate = () => {
    if (!title.trim()) return "El título es requerido";
    if (!description.trim()) return "La descripción no puede estar vacía";

    const prizeFinal = normalizeThousandRule(prizeValueInput);
    if (!prizeFinal || prizeFinal < 1000) {
      return "El valor del premio es obligatorio y debe ser un entero ≥ 1000";
    }

    if (String(participantGoal).trim() !== "") {
      const goalInt = parseIntOrNull(participantGoal);
      if (!goalInt || goalInt <= 0)
        return "El objetivo de participantes debe ser un entero mayor a 0";

      // Mínimo requerido según obligatoriedad y mínimo de tickets actual
      if (!POT_CONTRIBUTION_CLIENT) return "Cargando configuración de precios… probá de nuevo en un segundo";
      const baseNeeded = Math.ceil(prizeFinal / POT_CONTRIBUTION_CLIENT);
      const divisor = minTicketsMandatory ? Math.max(1, Number(minTicketsPerParticipant || 1)) : 1;
      const minRequired = Math.ceil(baseNeeded / divisor);
      if (goalInt < minRequired) {
        return `El objetivo de participantes debe ser ≥ ${minRequired}`;
      }
    }

    // Restricciones si ya hay participantes (salteadas para SUPERADMIN)
    if (participantsCount > 0 && !isSuperAdmin) {
      if (!prevMandatory && minTicketsMandatory) {
        return "No podés activar la obligatoriedad de chances porque ya hay participantes.";
      }
      if (minTicketsPerParticipant > prevMinTickets) {
        return `No podés aumentar el mínimo de chances por participante (actual: ${prevMinTickets}). Solo podés mantener o disminuir.`;
      }
    }

    // Fechas
    const now = new Date();
    const endDate = endsAt ? new Date(endsAt) : null;
    const startDate = startsAt ? new Date(startsAt) : null;

    if (endDate && isNaN(endDate.getTime())) return "Fecha de finalización inválida";
    if (startDate && isNaN(startDate.getTime())) return "Fecha de inicio inválida";
    if (endDate && endDate <= now) return "La fecha de finalización debe ser futura";
    if (startDate && startDate <= now) return "La fecha de inicio debe ser futura";
    if (startDate && endDate && startDate >= endDate)
      return "La fecha de inicio debe ser anterior a la fecha de finalización";

    if (file) {
      if (!ALLOWED_TYPES.includes(file.type))
        return "Formato de imagen no soportado (usa JPG/PNG/WebP/AVIF)";
      if (file.size > MAX_FILE_BYTES) return "La imagen supera el tamaño máximo (10MB)";
    }

    if (minTicketsPerParticipant < 1)
      return "El mínimo de chances por participante debe ser al menos 1";
    if (minTicketsPerParticipant > maxMinTickets)
      return `El mínimo de tickets por participante no puede superar ${maxMinTickets} (asegura que haya al menos 2 participantes).`;

    // Video: YouTube, Instagram, TikTok o Facebook
    const vc = youtubeUrl ? parseVideoUrl(youtubeUrl) : null;
    if (vc?.error) return vc.error;

    return null;
  };

  // -------- Subida de imagen (si se cambió)
  const maybeUploadImage = async () => {
    // Si no hay nuevo archivo, devolvemos la actual (puede ser "" para quitar)
    if (!file) return currentImageUrl || null;
    setImageError("");
    setUploading(true);
    try {
      let toUpload = file;
      try {
        toUpload = await resizeImageFile(file, 1600, 0.85);
      } catch (e) {
        console.warn("Resize falló; subiendo original:", e);
      }
      const fd = new FormData();
      fd.append("file", toUpload);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "No se pudo subir la imagen");
      return data?.url || null;
    } catch (e) {
      setImageError(e.message || "Error subiendo imagen");
      return currentImageUrl || null; // volvemos a la anterior si falla
    } finally {
      setUploading(false);
    }
  };

  // -------- Guardar cambios (PUT /api/raffles/[id])
  const handleSave = async (e) => {
    e.preventDefault();
    setError("");

    const v = validate();
    if (v) {
      setError(v);
      return;
    }

    const prizeFinal = normalizeThousandRule(prizeValueInput);

    // Si se deja vacío el objetivo, aplicamos el mínimo requerido automáticamente (coherente con "crear")
    const goalFromUx =
      String(participantGoal).trim() === "" && prizeFinal
        ? (minParticipantsUX ?? (POT_CONTRIBUTION_CLIENT ? Math.ceil(prizeFinal / POT_CONTRIBUTION_CLIENT) : null))
        : null;

    const maxParticipants =
      String(participantGoal).trim() === ""
        ? goalFromUx
        : parseInt(participantGoal, 10);

    // Quitar footer viejo y reconstruir con las reglas actuales
    const baseDesc = description.trim();
    const footer = buildRulesFooter(
      Math.max(1, Number(minTicketsPerParticipant)),
      Boolean(minTicketsMandatory)
    );
    const finalDescription = `${baseDesc}${footer}`;

    setSaving(true);
    try {
      const finalImageUrl = await maybeUploadImage();

      if (category === "Servicios" && (!serviceArea?.zone || serviceArea.zone.trim().length < 3 || serviceArea.lat == null)) {
        throw new Error("Para un servicio, escribí la zona y marcala en el mapa.");
      }
      const payload = {
        title: title.trim(),
        description: finalDescription,
        prizeValue: prizeFinal,
        ...(maxParticipants != null ? { participantLimit: maxParticipants } : {}),
        imageUrl: finalImageUrl ?? null,
        startsAt: startsAt || null,
        endsAt: endsAt || null,
        prizeCategory: category || null,
        ...(category === "Servicios" && serviceArea
          ? { serviceZone: serviceArea.zone, serviceLat: serviceArea.lat, serviceLng: serviceArea.lng, serviceRadiusKm: serviceArea.radiusKm || 10 }
          : {}),
        isPrivate,
        youtubeUrl: youtubeUrl || null,
        freeShipping,
        // reglas persistentes
        minTicketsPerParticipant: Math.max(1, Number(minTicketsPerParticipant)),
        minTicketsIsMandatory: Boolean(minTicketsMandatory),
      };

      const res = await fetch(`/api/raffles/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || data?.message || "No se pudo guardar");

      // ✅ Ir al sorteo publicado (vista pública)
      router.push(`/sorteo/${id}`);
      return;
    } catch (err) {
      console.error("Error saving raffle:", err);
      setError(err.message || "No se pudo guardar el sorteo");
    } finally {
      setSaving(false);
    }
  };

  // -------- Eliminar sorteo
  const handleDelete = async () => {
    if (!confirm("¿Eliminar este sorteo? Esta acción no se puede deshacer.")) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/raffles/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || data?.message || "No se pudo eliminar");
      router.push("/admin");
    } catch (err) {
      console.error("Error deleting raffle:", err);
      setError(err.message || "No se pudo eliminar el sorteo");
    } finally {
      setDeleting(false);
    }
  };

  const onChangePrize = (e) => setPrizeValueInput(onlyDigits(e.target.value));
  const onChangeGoal = (e) => setParticipantGoal(onlyDigits(e.target.value));

  const canSubmit =
    loaded &&
    !!title.trim() &&
    !!description.trim() &&
    !!normalizeThousandRule(prizeValueInput) &&
    !uploading &&
    !saving;

  const disabledReason = !loaded
    ? "Cargando sorteo…"
    : !normalizeThousandRule(prizeValueInput)
    ? "Ingresá un valor de premio válido"
    : !title.trim()
    ? "Completá el título"
    : !description.trim()
    ? "Completá la descripción"
    : uploading
    ? "Esperá a que termine la subida de imagen"
    : "";

  const DESC_MAX = 600;

  const minTicketsProb = useMemo(() => {
    if (!minTicketsPerParticipant || !totalParticipantsEstimado) return null;
    return probabilityPct(minTicketsPerParticipant, totalParticipantsEstimado);
  }, [minTicketsPerParticipant, totalParticipantsEstimado]);


  /* =======================
     UI
     ======================= */

  if (loadError) {
    return (
      <div className="min-h-screen bg-app app-glow text-fg p-6">
        <div className="max-w-2xl mx-auto">
          <div className="bg-rose-500/5 border border-rose-500/30 rounded-2xl p-8 backdrop-blur-sm">
            <h1 className="text-xl font-semibold text-rose-700 dark:text-rose-300 mb-2">No se pudo cargar el sorteo</h1>
            <p className="text-muted">{loadError}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="min-h-screen bg-app app-glow text-fg p-6">
        <div className="max-w-2xl mx-auto">
          <div className="animate-pulse space-y-6">
            <div className="h-10 bg-card rounded-xl border border-line"></div>
            <div className="h-40 bg-card rounded-xl border border-line"></div>
            <div className="h-12 bg-card rounded-xl border border-line"></div>
          </div>
        </div>
      </div>
    );
  }

  // Flags de restricción en UI (no aplican al SUPERADMIN)
  const hasParticipants = !isSuperAdmin && participantsCount > 0;
  const cannotIncreaseMin = hasParticipants && minTicketsPerParticipant > prevMinTickets;
  const cannotEnableMandatory = hasParticipants && !prevMandatory && minTicketsMandatory;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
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
                <h1 className="text-2xl font-bold text-fg">Editar Sorteo</h1>
              </div>
              <p className="text-muted">ID: <span className="font-mono text-orange-700 dark:text-orange-300">{id}</span></p>
            </div>
          </div>

          <div className="p-8">
            {/* Error */}
            {(error || cannotIncreaseMin || cannotEnableMandatory) && (
              <div className="mb-6 p-5 bg-red-500/15 border border-red-800 rounded-xl">
                <div className="flex items-start">
                  <svg className="h-5 w-5 text-red-600 dark:text-red-400 mt-0.5 mr-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1H9z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <div className="text-red-700 dark:text-red-300">
                    {error && <p className="mb-1">{error}</p>}
                    {cannotEnableMandatory && (
                      <p className="mb-1">No podés activar la obligatoriedad de chances porque ya hay participantes.</p>
                    )}
                    {cannotIncreaseMin && (
                      <p>No podés aumentar el mínimo de chances por participante (actual: {prevMinTickets}).</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Aviso amarillo: solo si NO es super */}
            {hasParticipants && (
              <div className="mb-6 p-4 bg-amber-500/15 border border-amber-800 rounded-xl text-amber-800 dark:text-amber-200 text-sm">
                Este sorteo ya tiene participantes. Solo podés <b>mantener o reducir</b> el mínimo de chances por participante y no podés <b>activar</b> la obligatoriedad si no lo estaba.
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-7">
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
                  maxLength={100}
                  required
                />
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
                  maxLength={DESC_MAX}
                  required
                />
              </div>

              {/* Video promocional */}
              <VideoLinkField value={youtubeUrl} onChange={setYoutubeUrl} />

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
                    placeholder="Ej: 500 (→ $500.000) o 1000 literal"
                    value={prizeValueInput}
                    onChange={onChangePrize}
                    required
                  />
                  <p className="text-xs text-muted mt-1">
                    Valor del premio: {moneyFmt.format(prizeValueNormalized || 0)}
                  </p>
                </div>

                {/* Tickets: se calculan solos con el valor del premio; solo se pueden ampliar */}
                <div>
                  <span className="block text-sm font-medium text-fg mb-2">
                    Chances del sorteo
                    <Tip expr="guino">Los calculamos solos con lo que querés recibir. Si querés que entre más gente, podés ampliarlos.</Tip>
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
                    />
                    <span className="text-sm text-fg">Ampliar la cantidad de chances</span>
                  </label>
                  {extraOn ? (
                    <div className="mt-2 flex items-center gap-2">
                      <button type="button" onClick={() => setExtraTickets((n) => Math.max(1, n - 1))} className="h-10 w-10 rounded-xl bg-hover text-lg font-bold ring-1 ring-line" aria-label="Menos tickets extra">−</button>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={extraTickets}
                        onChange={(e) => setExtraTickets(Math.max(0, Math.min(10000, parseInt(e.target.value.replace(/\D/g, "") || "0", 10))))}
                        className="h-10 w-20 rounded-xl border border-line bg-hover text-center font-bold text-fg"
                        aria-label="Tickets extra"
                      />
                      <button type="button" onClick={() => setExtraTickets((n) => Math.min(10000, n + 1))} className="h-10 w-10 rounded-xl bg-hover text-lg font-bold ring-1 ring-line" aria-label="Más tickets extra">+</button>
                      <span className="text-sm text-muted">chances extra</span>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-muted">Se calculan solos para cubrir tu premio.</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Visibilidad<Tip align="right">“No listado”: no aparece en Sorteos, solo entra quien tenga el link o el QR.</Tip></label>
                  {listingLocked ? (
                    <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
                      🔗 <b>Sin listar</b> por la moderación: se participa con el link o el QR.
                      {listingLockedNote ? <span className="block text-xs mt-1">Motivo: {listingLockedNote}</span> : null}
                    </div>
                  ) : (
                  <div className="flex items-center h-[52px] bg-hover border border-line rounded-xl px-4">
                    <input
                      id="isPrivate"
                      type="checkbox"
                      checked={isPrivate}
                      onChange={(e) => setIsPrivate(e.target.checked)}
                      className="h-4 w-4 text-orange-600 rounded border-line"
                    />
                    <label htmlFor="isPrivate" className="ml-3 text-sm text-muted">
                      No listado (acceso por link)
                    </label>
                  </div>
                  )}
                </div>
              </div>

              {/* Entrega */}
              <div>
                <label className="block text-sm font-medium text-fg mb-2">Entrega</label>
                <div className="flex items-center h-[52px] bg-hover border border-line rounded-xl px-4">
                  <input
                    id="freeShipping"
                    type="checkbox"
                    checked={freeShipping}
                    onChange={(e) => setFreeShipping(e.target.checked)}
                    className="h-4 w-4 text-orange-600 rounded border-line"
                  />
                  <label htmlFor="freeShipping" className="ml-3 text-sm text-muted">
                    Envío gratis (si no, se acuerda entrega)
                  </label>
                </div>
              </div>

              {category === "Servicios" && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-line bg-hover px-4 py-3 text-sm">
                    <b>🤝 Servicio:</b> día y hora se coordinan con el ganador. Marcá la zona donde lo prestás.
                  </div>
                  <ServiceZonePicker value={serviceArea} onChange={setServiceArea} />
                </div>
              )}

              {/* Categoría + mínimo tickets (stepper + toggle obligatoriedad) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Categoría</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full bg-hover border border-line rounded-xl px-4 py-3.5 text-fg"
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
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 gap-4">
                    <label className="block text-sm font-medium text-fg">
                      Chances sugeridas por participante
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
                        disabled={!isSuperAdmin && (hasParticipants && !prevMandatory)}
                        title={!isSuperAdmin && (hasParticipants && !prevMandatory) ? "No podés activar obligatoriedad con participantes existentes" : ""}
                      />
                    </div>
                  </div>

                  <div className="inline-flex items-center bg-hover border border-line rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setMinTickets((v) => Math.max(1, v - 1))}
                      aria-label="Disminuir"
                      className="px-4 py-3.5 hover:bg-hover disabled:opacity-50"
                      disabled={minTicketsPerParticipant <= 1}
                    >
                      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor"><path d="M5 12h14"></path></svg>
                    </button>

                    <div className="min-w-[64px] text-center px-3 py-3.5 font-semibold text-fg select-none">
                      {minTicketsPerParticipant}
                    </div>

                    <button
                      type="button"
                      onClick={() => setMinTickets((v) => Math.min(maxMinTickets, v + 1))}
                      aria-label="Aumentar"
                      className="px-4 py-3.5 hover:bg-hover disabled:opacity-50"
                      disabled={!isSuperAdmin && (minTicketsPerParticipant >= maxMinTickets || (hasParticipants && minTicketsPerParticipant >= prevMinTickets))}
                      title={!isSuperAdmin && (hasParticipants && minTicketsPerParticipant >= prevMinTickets) ? `No podés aumentar por encima de ${prevMinTickets} con participantes` : ""}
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
                    {!isSuperAdmin && hasParticipants && (
                      <div className="mt-1 text-amber-700 dark:text-amber-300">
                        Con participantes: solo podés mantener o disminuir el mínimo actual ({prevMinTickets}).
                      </div>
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

              {/* Fechas */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Fecha de inicio (opcional)</label>
                  <DateTimePicker value={startsAt} onChange={setStartsAt} min={nowArInput()} placeholder="Tocá para elegir día y hora" />
                </div>

                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Fecha de finalización</label>
                  <DateTimePicker value={endsAt} onChange={setEndsAt} min={startsAt || nowArInput()} placeholder="Tocá para elegir día y hora" />
                </div>
              </div>

              {/* Imagen: un solo cuadro (clic, soltar, pegar) y encuadre arrastrando */}
              <div>
                <ImageFramer
                  aspect={4 / 3}
                  maxWidthClass="max-w-lg"
                  hint="Este recuadro tiene la forma exacta con la que se ve en el inicio, en Sorteos y en la página del sorteo."
                  initialUrl={currentImageUrl}
                  disabled={uploading}
                  onChange={(f) => {
                    if (f) {
                      setFile(f);
                    } else {
                      setFile(null);
                      setCurrentImageUrl("");
                    }
                  }}
                />
                {imageError && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{imageError}</p>}
                {uploading && <p className="mt-2 text-xs text-muted">Subiendo y optimizando imagen…</p>}
              </div>

              {/* Error o lo que falta, junto al botón de guardar */}
              {(error || (!canSubmit && disabledReason)) && (
                <div
                  role="alert"
                  className={`rounded-xl px-4 py-3 text-sm ${
                    error
                      ? "border border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300"
                      : "border border-amber-500/40 bg-amber-500/10 text-fg"
                  }`}
                >
                  {error ? <>⚠️ {error}</> : <>Para guardar falta: <b>{disabledReason}</b>.</>}
                </div>
              )}

              {/* Botones */}
              <div className="flex flex-col sm:flex-row gap-4 pt-6 border-t border-line">
                <button
                  type="submit"
                  disabled={!canSubmit || (!isSuperAdmin && (cannotIncreaseMin || cannotEnableMandatory))}
                  className="group flex-1 px-6 py-3.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl font-medium hover:from-orange-600 hover:to-orange-700 focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 focus:ring-offset-[var(--app-bg)] disabled:from-transparent disabled:to-transparent disabled:bg-black/10 dark:disabled:bg-white/10 disabled:text-subtle disabled:shadow-none disabled:cursor-not-allowed transition-all"
                  title={
                    !canSubmit
                      ? disabledReason
                      : (!isSuperAdmin && cannotEnableMandatory)
                        ? "No podés activar obligatoriedad con participantes"
                        : (!isSuperAdmin && cannotIncreaseMin)
                          ? "No podés aumentar el mínimo con participantes"
                          : undefined
                  }
                >
                  {saving ? "Guardando..." : "Guardar cambios"}
                  {!canSubmit && (
                    <span className="ml-2 text-xs opacity-80 hidden sm:inline">— {disabledReason}</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => router.push(`/sorteo/${id}`)}
                  className="px-6 py-3.5 border border-line text-muted rounded-xl font-medium hover:bg-hover transition-all"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="px-6 py-3.5 bg-gradient-to-r from-rose-600 to-rose-700 text-white rounded-xl hover:from-rose-700 hover:to-rose-800 disabled:opacity-70 disabled:cursor-not-allowed transition-all font-medium"
                >
                  {deleting ? "Eliminando..." : "Eliminar sorteo"}
                </button>
              </div>
            </form>
          </div>

          {/* Footer info */}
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
              <div className="ml-3 flex-1 text-sm text-muted">
                <p>Si dejás vacío el objetivo, se aplicará automáticamente el mínimo requerido para cubrir el premio.</p>
                <p>El mínimo de chances por participante tiene tope dinámico para asegurar ≥2 participantes (mitad del total estimado).</p>
                {!isSuperAdmin && hasParticipants && (
                  <p className="mt-1 text-amber-800 dark:text-amber-200">
                    Con participantes: solo se permite reducir el mínimo o mantenerlo; no se puede volver obligatorio si no lo era.
                  </p>
                )}
              </div>
            </div>
          </div>
          {/* /Footer */}
        </div>
      </div>

    </div>
  );
}

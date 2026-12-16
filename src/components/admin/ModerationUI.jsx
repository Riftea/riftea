"use client";
// Piezas compartidas del panel de moderación (sorteos y contenido digital):
// tarjeta con imagen grande, datos clave y las 3 decisiones; modal con motivos rápidos.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { UNLISTED_REASONS } from "@/lib/listing-lock";

const cx = (...xs) => xs.filter(Boolean).join(" ");

export const REJECT_REASONS = [
  "Imagen de mala calidad",
  "Descripción insuficiente",
  "Categoría incorrecta",
  "Artículo no permitido",
  "Contenido duplicado",
];

export function Badge({ tone = "neutral", children }) {
  const tones = {
    neutral: "bg-hover text-fg/80 ring-line",
    amber: "bg-amber-500/15 text-amber-800 dark:text-amber-200 ring-amber-400/40",
    green: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 ring-emerald-400/40",
    red: "bg-red-500/15 text-red-800 dark:text-red-200 ring-red-400/40",
    sky: "bg-sky-500/15 text-sky-800 dark:text-sky-200 ring-sky-400/40",
  };
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", tones[tone])}>
      {children}
    </span>
  );
}

/**
 * media: nodo con la imagen (ocupa una caja 4:3 a la izquierda)
 * facts: [{ label, value }] — datos clave en grilla
 * actions: [{ key, label, onClick, kind: "approve"|"unlisted"|"reject"|"ghost"|"danger", title }]
 */
export function ModerationCard({ media, href, title, badges, subtitle, facts = [], description, links, note, actions = [], busy }) {
  return (
    <article className={cx("overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition", busy && "opacity-60 pointer-events-none")}>
      <div className="grid gap-0 md:grid-cols-[260px_1fr]">
        <a href={href} target="_blank" rel="noopener noreferrer" className="relative block aspect-[4/3] overflow-hidden bg-elev md:m-4 md:mr-0 md:self-start md:rounded-xl md:ring-1 md:ring-line" title="Abrir en otra pestaña">
          {media}
        </a>

        <div className="flex min-w-0 flex-col gap-3 p-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5">{badges}</div>
            <a href={href} target="_blank" rel="noopener noreferrer" className="block text-lg font-bold leading-snug text-fg hover:underline">
              {title}
            </a>
            {subtitle && <div className="text-sm text-muted">{subtitle}</div>}
          </div>

          {facts.length > 0 && (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {facts.map((f) => (
                <div key={f.label} className="rounded-xl bg-elev px-3 py-2 ring-1 ring-line">
                  <dt className="text-[11px] uppercase tracking-wide text-subtle">{f.label}</dt>
                  <dd className="truncate text-sm font-semibold text-fg">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {description && <p className="line-clamp-3 whitespace-pre-line text-sm text-fg/80">{description}</p>}
          {links}
          {note}

          {actions.length > 0 && (
            <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
              {actions.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  onClick={a.onClick}
                  title={a.title}
                  className={cx(
                    "rounded-xl px-4 py-2 text-sm font-semibold transition",
                    a.kind === "approve" && "bg-emerald-600 text-white hover:bg-emerald-700",
                    a.kind === "unlisted" && "bg-amber-500 text-white hover:bg-amber-600",
                    a.kind === "reject" && "bg-red-600 text-white hover:bg-red-700",
                    a.kind === "danger" && "border border-red-500/60 text-red-600 hover:bg-red-500/10 dark:text-red-400",
                    (!a.kind || a.kind === "ghost") && "border border-line text-fg hover:bg-hover"
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

/** Nota de color (motivo de rechazo / de "sin listar") */
export function ReasonNote({ tone = "amber", label, text }) {
  if (!text) return null;
  const cls =
    tone === "red"
      ? "border-red-400/40 bg-red-500/10 text-red-800 dark:text-red-200"
      : "border-amber-400/40 bg-amber-500/10 text-amber-800 dark:text-amber-200";
  return (
    <div className={cx("rounded-xl border px-3 py-2 text-sm", cls)}>
      <b>{label}:</b> {text}
    </div>
  );
}

/**
 * Modal de decisión. mode: "unlisted" (motivo opcional) | "reject" (motivo obligatorio)
 * onSubmit(reasonText) → promesa
 */
export function DecisionModal({ open, mode, itemTitle, kindLabel = "publicación", onClose, onSubmit }) {
  const presets = mode === "reject" ? REJECT_REASONS : UNLISTED_REASONS;
  const [picked, setPicked] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (open) {
      setPicked(presets[0]);
      setNote("");
      setErr("");
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open || typeof document === "undefined") return null;

  const isReject = mode === "reject";
  const text = [picked, note.trim()].filter(Boolean).join(" — ").slice(0, 450);
  const canSend = isReject ? !!text : true;

  async function send() {
    setBusy(true);
    setErr("");
    try {
      await onSubmit(text);
      onClose();
    } catch (e) {
      setErr(e?.message || "No se pudo guardar");
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" onClick={() => !busy && onClose()}>
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-elev text-fg shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className={cx("px-5 py-4 text-white", isReject ? "bg-red-600" : "bg-amber-500")}>
          <h3 className="text-lg font-bold">{isReject ? "Rechazar" : "Aprobar sin listar"}</h3>
          {itemTitle && <p className="text-sm text-white/90 line-clamp-1">“{itemTitle}”</p>}
        </div>

        <div className="space-y-4 p-5">
          <p className="text-sm text-muted">
            {isReject
              ? `La ${kindLabel} no se publica. El creador ve el motivo y puede corregirla.`
              : `Se aprueba, pero no aparece en los listados de Riftea: solo se entra con el link o el QR. El creador no puede volver a listarla.`}
          </p>

          <div className="flex flex-wrap gap-2">
            {presets.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setPicked(picked === r ? "" : r)}
                className={cx(
                  "rounded-full px-3 py-1.5 text-sm ring-1 transition",
                  picked === r
                    ? isReject
                      ? "bg-red-500/15 ring-red-500 text-red-800 dark:text-red-200"
                      : "bg-amber-500/15 ring-amber-500 text-amber-800 dark:text-amber-200"
                    : "bg-card ring-line hover:bg-hover"
                )}
              >
                {r}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-sm text-muted">Detalle para el creador {isReject && !picked ? "(obligatorio)" : "(opcional)"}</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 300))}
              rows={3}
              placeholder="Ej: la foto está muy oscura, subí una con buena luz"
              className="w-full rounded-xl border border-line bg-card p-3 text-sm outline-none placeholder:text-subtle focus:border-orange-400"
            />
          </div>

          {err && <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-700 dark:text-red-300">{err}</div>}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-xl border border-line px-4 py-2 text-sm hover:bg-hover disabled:opacity-50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={send}
            disabled={busy || !canSend}
            className={cx(
              "rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50",
              isReject ? "bg-red-600 hover:bg-red-700" : "bg-amber-500 hover:bg-amber-600"
            )}
          >
            {busy ? "Guardando…" : isReject ? "Rechazar" : "Aprobar sin listar"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

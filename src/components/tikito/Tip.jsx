"use client";
// Globito de ayuda "!": en la compu aparece al pasar el mouse (medio segundo), en el celu al tocarlo.
// Si el ayudante está activado, lo cuenta Tikito; si no, solo el texto.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Tikito from "./Tikito";

const KEY = "riftea:tikito";
const EVENT = "riftea:tikito";

export function readTikitoOn() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setTikitoOn(on) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

export function useTikitoOn() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const sync = () => setOn(readTikitoOn());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return on;
}

/**
 * <Tip>Texto del consejo</Tip>  →  "!" al lado de un título.
 * expr: expresión de Tikito ("feliz" | "guino" | "sorpresa" | "festejo")
 * align: "left" | "right" (de qué lado se abre el globito)
 */
export default function Tip({ children, expr = "feliz", align = "left", label = "Ayuda" }) {
  const on = useTikitoOn();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null); // posición fija del globito, siempre dentro de la pantalla
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const boxRef = useRef(null);
  const timer = useRef(null);
  const hoverable = useRef(false);

  useEffect(() => {
    hoverable.current = typeof window !== "undefined" && window.matchMedia?.("(hover: hover)").matches;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (boxRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return;
      clearTimeout(timer.current);
      setOpen(false);
    };
    const place = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(304, window.innerWidth - 16);
      const want = align === "right" ? r.right - w : r.left - 12;
      const left = Math.max(8, Math.min(want, window.innerWidth - w - 8));
      const h = popRef.current?.offsetHeight || 190; // alto real del globo (con Tiketito asomado)
      const below = r.bottom + 6;
      const top = below + h > window.innerHeight - 8 && r.top - 6 - h > 8 ? r.top - 6 - h : below;
      setPos({ left, top, width: w });
    };
    place();
    const raf = requestAnimationFrame(place); // otra vez cuando ya se sabe el alto
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      clearTimeout(timer.current);
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      cancelAnimationFrame(raf);
    };
  }, [open, align]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const enter = () => {
    if (!hoverable.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), 500);
  };
  const leave = () => {
    if (!hoverable.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 200);
  };

  return (
    <span ref={boxRef} className="relative inline-flex align-middle" onMouseEnter={enter} onMouseLeave={leave}>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearTimeout(timer.current); // que el hover no lo vuelva a abrir
          setOpen((o) => !o);
        }}
        className="ml-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-[12px] font-black leading-none text-white shadow-sm ring-2 ring-orange-500/20 hover:bg-orange-600 dark:bg-violet-500 dark:ring-violet-500/25 dark:hover:bg-violet-600"
      >
        !
      </button>

      {open &&
        pos &&
        createPortal(
          <span
            ref={popRef}
            role="tooltip"
            onMouseEnter={enter}
            onMouseLeave={leave}
            style={{ position: "fixed", left: pos.left, top: pos.top, width: pos.width }}
            className={`z-[90] block ${on ? "pt-[68px]" : ""}`}
          >
            {on && (
              <>
                {/* Tiketito asomado arriba del globo (las piernas quedan detrás) */}
                <span className={`tikito-pop absolute top-0 ${align === "right" ? "left-5" : "right-5"}`}>
                  <Tikito expr={expr} size={64} />
                </span>
              </>
            )}
            <span
              className={`relative block rounded-[22px] bg-elev px-4 pb-3.5 text-left text-[14px] font-medium normal-case leading-snug tracking-normal text-fg shadow-xl shadow-orange-500/15 dark:shadow-black/50 ${
                on ? "border-2 border-orange-500 pt-3 dark:border-violet-400" : "border border-line pt-2.5"
              }`}
            >
              {on && (
                <>
                  {/* piquito hacia Tiketito */}
                  <span
                    aria-hidden
                    className={`absolute -top-[9px] h-4 w-4 rotate-45 border-l-2 border-t-2 border-orange-500 bg-elev dark:border-violet-400 ${
                      align === "right" ? "left-12" : "right-12"
                    }`}
                  />
                  <b className="mb-1.5 inline-block rounded-full bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-0.5 text-[13px] font-black italic text-white shadow-sm dark:from-violet-500 dark:to-fuchsia-500">
                    Tiketito
                  </b>
                </>
              )}
              <span className="block">{children}</span>
            </span>
          </span>,
          document.body
        )}
    </span>
  );
}

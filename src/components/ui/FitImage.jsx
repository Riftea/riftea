"use client";
// Muestra la foto ENTERA (nunca la recorta), como una vidriera.
// El recuadro toma el color del borde de la foto (ej. el gris claro de una foto de producto),
// así no se ve "una foto pegada" dentro de un cuadrado de otro color.
// Si no se puede leer el color (o el borde no es liso), fondo blanco + mix-blend-multiply.
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { edgeColorOf } from "@/lib/edge-color";

const cache = new Map();
const FADE_X = "linear-gradient(to right, transparent 0, #000 9%, #000 91%, transparent 100%)";
const FADE_Y = "linear-gradient(to bottom, transparent 0, #000 9%, #000 91%, transparent 100%)";
const FEATHER = {
  WebkitMaskImage: `${FADE_X}, ${FADE_Y}`,
  maskImage: `${FADE_X}, ${FADE_Y}`,
  WebkitMaskComposite: "source-in",
  maskComposite: "intersect",
};

export default function FitImage({ src, alt = "", className = "", imgClassName = "", eager = false }) {
  const [bg, setBg] = useState(() => (src && cache.has(src) ? cache.get(src) : null));

  useEffect(() => {
    if (!src) return;
    if (cache.has(src)) {
      setBg(cache.get(src));
      return;
    }
    let alive = true;
    const probe = new Image();
    probe.crossOrigin = "anonymous";
    probe.onload = () => {
      let c = null;
      try {
        c = edgeColorOf(probe);
      } catch {
        c = null; // la imagen no permite leer sus colores (CORS)
      }
      cache.set(src, c);
      if (alive) setBg(c);
    };
    probe.onerror = () => cache.set(src, null);
    probe.src = src;
    return () => {
      alive = false;
    };
  }, [src]);

  if (!src) return null;
  return (
    <div
      className={`absolute inset-0 flex items-center justify-center overflow-hidden ${bg ? "" : "bg-white"} ${className}`}
      style={bg ? { background: bg } : undefined}
    >
      <img
        src={src}
        alt={alt}
        // Con fondo del mismo color, los bordes de la foto se funden suave con el recuadro
        style={bg ? FEATHER : undefined}
        className={`max-h-full max-w-full object-contain ${bg ? "" : "h-full w-full mix-blend-multiply"} ${imgClassName}`}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        draggable={false}
      />
    </div>
  );
}

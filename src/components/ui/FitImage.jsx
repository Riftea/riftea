// Muestra la foto ENTERA (nunca la recorta) sobre un fondo blanco, como una vidriera.
// mix-blend-multiply hace que el fondo blanco de las fotos de producto se funda con el
// recuadro, así no se ve "un cuadrado blanco pegado".
/* eslint-disable @next/next/no-img-element */
export default function FitImage({ src, alt = "", className = "", imgClassName = "", eager = false }) {
  if (!src) return null;
  return (
    <div className={`absolute inset-0 overflow-hidden bg-white ${className}`}>
      <img
        src={src}
        alt={alt}
        className={`h-full w-full object-contain mix-blend-multiply ${imgClassName}`}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        draggable={false}
      />
    </div>
  );
}

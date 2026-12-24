"use client";
// Tapa vertical del contenido: afiche de cine (2:3) o libro (lomo a la izquierda).
// Sin imagen, arma una tapa con el título y colores estables.
import { typeInfo, categoryLabel, coverGradient, ageInfo, kindLabel } from "@/lib/product-catalog";

export default function ProductCover({ product, className = "", showBadge = true, showAge = true }) {
  const info = typeInfo(product?.type);
  const isBook = info.shape === "book";
  const title = product?.title || "";

  return (
    <div
      className={`relative aspect-[2/3] overflow-hidden shadow-xl ring-1 ring-black/20 ${
        isBook ? "rounded-r-xl rounded-l-sm" : "rounded-xl"
      } ${className}`}
      style={product?.coverUrl ? undefined : { background: coverGradient(title) }}
    >
      {product?.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.coverUrl} alt={title} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      ) : (
        <div className="absolute inset-0 flex flex-col justify-between p-4 text-white">
          <span className="text-3xl drop-shadow">{info.icon}</span>
          <span className="text-lg font-extrabold leading-tight drop-shadow line-clamp-5">{title}</span>
          <span className="text-[11px] uppercase tracking-widest opacity-80">{categoryLabel(product?.category) || info.label}</span>
        </div>
      )}

      {/* Lomo de libro */}
      {isBook && (
        <>
          <div className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/45 via-black/15 to-transparent" />
          <div className="absolute inset-y-0 left-3 w-px bg-white/25" />
        </>
      )}
      {/* Brillo */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/20" />

      {showBadge && (
        <span className="absolute top-2 right-2 max-w-[85%] truncate whitespace-nowrap rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur" title={info.label}>
          {info.icon} {kindLabel(product)}
        </span>
      )}
      {showAge && product?.ageRange && (
        <span className="absolute bottom-2 right-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-900">
          {ageInfo(product.ageRange)?.short || product.ageRange}
        </span>
      )}
    </div>
  );
}

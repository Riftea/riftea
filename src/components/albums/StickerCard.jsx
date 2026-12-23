"use client";
// Figurita: imagen vertical 3:4 con su número. Las raras tienen borde plateado y las legendarias,
// dorado con brillo. Si no la tenés, se ve el hueco en gris con el número (como en el álbum de papel).
export const RARITY = {
  COMMON: { label: "Común", ring: "ring-2 ring-white/80", badge: "bg-zinc-800 text-white" },
  RARE: { label: "Rara", ring: "ring-4 ring-sky-300", badge: "bg-sky-500 text-white" },
  LEGENDARY: { label: "Legendaria", ring: "ring-4 ring-amber-400", badge: "bg-amber-400 text-zinc-900" },
};

export default function StickerCard({ s, size = "md", isNew = false, onClick }) {
  const r = RARITY[s.rarity] || RARITY.COMMON;
  const have = s.count > 0 || s.imageUrl;
  const dims = size === "lg" ? "w-44 sm:w-52" : size === "sm" ? "w-20" : "w-full";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`relative ${dims} aspect-[3/4] overflow-hidden rounded-xl text-left ${have ? `${r.ring} shadow-md` : "border-2 border-dashed border-line bg-hover"}`}
    >
      {have && s.imageUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.thumbUrl || s.imageUrl} alt={s.title || `Figurita ${s.number}`} className="h-full w-full object-cover" loading="lazy" />
          {s.rarity === "LEGENDARY" && <span className="rf-shine pointer-events-none absolute inset-0" />}
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center text-muted">
          <span className="text-2xl font-black">{s.number}</span>
          {s.rarity !== "COMMON" && <span className="mt-1 text-[10px] font-semibold uppercase">{r.label}</span>}
        </div>
      )}
      {have && (
        <span className={`absolute left-1 top-1 rounded-md px-1.5 py-0.5 text-[10px] font-black ${r.badge}`}>{s.number}</span>
      )}
      {s.count > 1 && <span className="absolute right-1 top-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">x{s.count}</span>}
      {isNew && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-white">¡NUEVA!</span>}
      <style>{`.rf-shine{background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.55) 45%,transparent 60%);background-size:250% 100%;animation:rfshine 2.4s linear infinite}@keyframes rfshine{0%{background-position:150% 0}100%{background-position:-100% 0}}`}</style>
    </button>
  );
}

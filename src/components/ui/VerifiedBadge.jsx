// Sello de cuenta verificada (organizadores y vendedores revisados por Riftea)
export default function VerifiedBadge({ compact = false, className = "" }) {
  if (compact) {
    return (
      <span
        title="Verificado por Riftea: DNI y datos de cobro revisados"
        aria-label="Verificado"
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-500 text-[10px] font-black leading-none text-white align-middle ${className}`}
      >
        ✓
      </span>
    );
  }
  return (
    <span
      title="Verificado por Riftea: DNI y datos de cobro revisados"
      className={`inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:text-sky-200 ${className}`}
    >
      <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-sky-500 text-[9px] font-black text-white">✓</span>
      Verificado
    </span>
  );
}

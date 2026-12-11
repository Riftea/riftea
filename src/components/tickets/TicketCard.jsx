"use client";
// Ticket con forma de entrada: muescas a los lados, troquel punteado y talón derecho.
// Dorado = disponible; violeta = participando; verde/dorado = ganador; gris = terminado.
import Link from "next/link";
import { useRouter } from "next/navigation";

const THEMES = {
  AVAILABLE: {
    shell: "ticket-gold text-amber-950",
    border: "ring-amber-200/70",
    pill: "bg-white/70 text-amber-900",
    pillDot: "bg-amber-500",
    label: "Disponible",
    muted: "text-amber-900/70",
    perforation: "border-amber-900/25",
  },
  IN_RAFFLE: {
    shell: "bg-gradient-to-br from-[#1b1740] via-[#221a52] to-[#2a1d63] text-white",
    border: "ring-violet-400/50",
    pill: "bg-violet-500 text-white",
    pillDot: "bg-white",
    label: "Participando",
    muted: "text-white/60",
    perforation: "border-violet-300/30",
  },
  WINNER: {
    shell: "ticket-gold text-amber-950",
    border: "ring-yellow-200",
    pill: "bg-emerald-600 text-white",
    pillDot: "bg-white",
    label: "🏆 Ganador",
    muted: "text-amber-900/70",
    perforation: "border-amber-900/25",
  },
  LOST: {
    shell: "bg-gradient-to-br from-slate-800 to-slate-900 text-white/80",
    border: "ring-slate-500/40",
    pill: "bg-slate-600 text-white",
    pillDot: "bg-white/70",
    label: "Terminado",
    muted: "text-white/50",
    perforation: "border-slate-400/25",
  },
  USED: {
    shell: "bg-gradient-to-br from-slate-800 to-slate-900 text-white/70",
    border: "ring-slate-500/40",
    pill: "bg-slate-600 text-white",
    pillDot: "bg-white/70",
    label: "Usado",
    muted: "text-white/50",
    perforation: "border-slate-400/25",
  },
};

function fmtDay(d) {
  if (!d) return "";
  try {
    return new Date(d).toLocaleDateString("es-AR", { day: "numeric", month: "numeric" });
  } catch {
    return "";
  }
}

// Código de barras decorativo, estable por código
function Barcode({ seed, className = "" }) {
  let h = 7;
  const bars = [];
  for (let i = 0; i < 26; i++) {
    h = (h * 31 + String(seed).charCodeAt(i % String(seed).length || 0)) >>> 0;
    bars.push(1 + (h % 3));
  }
  return (
    <div className={`flex items-end gap-[2px] h-4 ${className}`} aria-hidden>
      {bars.map((w, i) => (
        <span key={i} className="h-full bg-current opacity-60" style={{ width: `${w}px` }} />
      ))}
    </div>
  );
}

const IconCal = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" />
  </svg>
);
const IconTicket = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" />
  </svg>
);

export default function TicketCard({ ticket, display, index = 0, onDelete, deleting }) {
  const router = useRouter();
  const t = ticket;
  const theme = THEMES[display] || THEMES.USED;
  const code = t.displayCode || t.code || (t.uuid ? t.uuid.slice(-8) : "—");
  const idKey = t.id || t.uuid;
  const raffle = t.raffle;
  const gold = display === "AVAILABLE" || display === "WINNER";
  const img = raffle?.imageUrl || raffle?.prizeImage;

  let raffleLine = "";
  if (raffle) {
    if (raffle.drawnAt || ["FINISHED", "COMPLETED"].includes(raffle.status)) raffleLine = "Sorteo realizado";
    else if (raffle.drawAt || raffle.status === "READY_TO_DRAW") raffleLine = "Sorteo en vivo";
    else raffleLine = "Se sortea al completarse";
  }

  return (
    <div
      className={`ticket-enter group relative ${gold ? "ticket-glow" : "ticket-soft"}`}
      style={{ animationDelay: `${Math.min(index, 18) * 55}ms` }}
    >
      <div
        role={raffle && display !== "AVAILABLE" ? "link" : undefined}
        tabIndex={raffle && display !== "AVAILABLE" ? 0 : undefined}
        onClick={(e) => {
          if (!raffle || display === "AVAILABLE") return;
          if (e.target.closest("a,button")) return; // los links internos mandan
          router.push(display === "WINNER" ? "/premios" : `/sorteo/${raffle.id}`);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && raffle && display !== "AVAILABLE") router.push(`/sorteo/${raffle.id}`);
        }}
        className={`${raffle && display !== "AVAILABLE" ? "cursor-pointer" : ""} ticket-shape ticket-edge relative flex min-h-[124px] rounded-xl ${theme.shell} transition-transform duration-300 group-hover:-translate-y-1`}
        style={{ "--edge": gold ? "rgba(255,248,220,.85)" : display === "IN_RAFFLE" ? "rgba(167,139,250,.75)" : "rgba(148,163,184,.45)" }}
      >
        {gold && <div className="ticket-shine pointer-events-none absolute inset-0 rounded-xl" />}

        {/* Izquierda: estado + código */}
        <div className="flex-1 min-w-0 px-4 py-3 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${theme.pill}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${theme.pillDot}`} />
              {theme.label}
            </span>
            <span className={`inline-flex items-center gap-1 text-xs ${theme.muted}`}>
              <IconCal /> {fmtDay(t.generatedAt || t.createdAt)}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[15px] sm:text-base font-extrabold tracking-wide whitespace-nowrap">
            <span>{code}</span>
            <span className={theme.muted}><IconTicket /></span>
          </div>
          <div className={`flex items-center justify-between ${theme.muted}`}>
            <Barcode seed={code} />
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
              <path d="M3 3h7v7H3zm2 2v3h3V5zm9-2h7v7h-7zm2 2v3h3V5zM3 14h7v7H3zm2 2v3h3v-3zm11-2h2v2h-2zm-2 2h2v2h-2zm2 2h2v2h-2zm2-2h2v2h-2zm0 4h2v2h-2zm-4 0h2v2h-2z" />
            </svg>
          </div>
        </div>

        {/* Troquel */}
        <div className={`my-3 border-l-2 border-dashed ${theme.perforation}`} />

        {/* Derecha: talón */}
        <div className="w-[42%] shrink-0 px-3 py-3 flex flex-col justify-between">
          {display === "AVAILABLE" ? (
            <Link
              href={`/sorteos?selectTicket=${encodeURIComponent(idKey)}`}
              className="my-auto block rounded-lg bg-gradient-to-b from-amber-300 to-orange-400 px-3 py-2 text-center shadow-md ring-1 ring-white/60 transition hover:brightness-105"
            >
              <span className="block text-sm font-extrabold text-amber-950">✨ Usar en sorteo</span>
              <span className="block text-[10px] text-amber-900/80">Buscar sorteos públicos</span>
            </Link>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <Link href={raffle ? `/sorteo/${raffle.id}` : "#"} className="text-sm font-bold leading-snug line-clamp-2 hover:underline">
                  {raffle?.title || "Sorteo"}
                </Link>
                {img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-lg object-cover bg-white ring-1 ring-white/30"
                    onError={(e) => {
                      e.currentTarget.replaceWith(Object.assign(document.createElement("span"), {
                        className: "h-9 w-9 shrink-0 rounded-lg bg-white/90 text-lg flex items-center justify-center",
                        textContent: "🎁",
                      }));
                    }}
                  />
                ) : (
                  <span className="h-9 w-9 shrink-0 rounded-lg bg-white/90 text-lg flex items-center justify-center">🎁</span>
                )}
              </div>
              <div>
                {display === "IN_RAFFLE" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" /> En curso
                  </span>
                )}
                {display === "WINNER" && (
                  <Link href="/premios" className="inline-flex rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    Reclamar premio →
                  </Link>
                )}
              </div>
              <div className={`flex items-center justify-between border-t pt-1.5 text-xs ${theme.muted} ${gold ? "border-amber-900/15" : "border-white/10"}`}>
                <span className="inline-flex items-center gap-1"><IconCal /> {raffleLine}</span>
                <IconTicket />
              </div>
            </>
          )}
        </div>
      </div>

      {onDelete && (
        <button
          type="button"
          onClick={() => onDelete(t)}
          disabled={deleting}
          className="absolute -top-2 -right-2 z-10 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white opacity-0 shadow transition group-hover:opacity-100 disabled:opacity-50"
          title="Eliminar ticket (superadmin)"
        >
          {deleting ? "…" : "🗑"}
        </button>
      )}
    </div>
  );
}

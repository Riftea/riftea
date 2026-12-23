"use client";
// Un ticket comprado = 5 chances. Muestra el ticket con sus 5 casilleros:
// libre, participando (en qué sorteo), ganó o no ganó.
import Link from "next/link";
import { CHANCES_PER_TICKET } from "@/lib/chances";

const cx = (...xs) => xs.filter(Boolean).join(" ");

const SLOT = {
  AVAILABLE: { label: "Libre", cls: "bg-amber-400/20 ring-amber-400/60 text-amber-900 dark:text-amber-100", dot: "bg-amber-400" },
  IN_RAFFLE: { label: "Jugando", cls: "bg-violet-500/15 ring-violet-400/60 text-violet-900 dark:text-violet-100", dot: "bg-violet-500" },
  WINNER: { label: "¡Ganó!", cls: "bg-yellow-400/30 ring-yellow-500 text-yellow-900 dark:text-yellow-100", dot: "bg-yellow-500" },
  LOST: { label: "No ganó", cls: "bg-hover ring-line text-muted", dot: "bg-slate-400" },
  USED: { label: "Usada", cls: "bg-hover ring-line text-muted", dot: "bg-slate-500" },
  EMPTY: { label: "No incluida", cls: "bg-hover/50 ring-line text-subtle line-through opacity-60", dot: "bg-slate-300" },
};

const fmtDate = (d) => {
  if (!d) return "";
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? "" : x.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });
};

/**
 * group: { code, createdAt, chances: [...], free, used }
 * displayOf: (chance) => "AVAILABLE" | "IN_RAFFLE" | "WINNER" | "LOST" | "USED"
 */
export default function TicketBundleCard({ group, displayOf, onDeleteChance, deletingId }) {
  const slots = [...group.chances];
  while (slots.length < CHANCES_PER_TICKET && group.chances[0]?.bundleCode) slots.push(null); // ticket incompleto (chances borradas)
  const states = slots.map((c) => (c ? displayOf(c) : "EMPTY"));
  const won = states.includes("WINNER");
  const playing = states.filter((s) => s === "IN_RAFFLE").length;

  // Sorteos en los que está jugando o jugó este ticket (sin repetir)
  const raffles = [];
  const seen = new Set();
  slots.forEach((c, i) => {
    if (!c?.raffle?.id || seen.has(c.raffle.id)) return;
    seen.add(c.raffle.id);
    const n = slots.filter((x) => x?.raffle?.id === c.raffle.id).length;
    raffles.push({ id: c.raffle.id, title: c.raffle.title, n, state: states[i] });
  });

  return (
    <article
      className={cx(
        "relative overflow-hidden rounded-2xl border bg-card shadow-sm",
        won ? "border-yellow-400 shadow-yellow-500/20" : "border-line"
      )}
    >
      {/* Cabecera estilo ticket con muescas */}
      <div className={cx("relative px-5 pt-4 pb-3 text-white", won ? "bg-gradient-to-r from-yellow-400 to-amber-500" : "bg-gradient-to-r from-orange-500 to-pink-600 dark:from-violet-600 dark:to-fuchsia-600")}>
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider opacity-85">Ticket</div>
            <div className="font-mono text-lg font-bold">#{group.code}</div>
          </div>
          <div className="text-right text-xs opacity-90">
            {fmtDate(group.createdAt)}
            <div className="font-semibold">
              {group.free} de {group.chances.length} libres
            </div>
          </div>
        </div>
        <span className="absolute -bottom-2 left-0 h-4 w-4 -translate-x-1/2 rounded-full bg-app" aria-hidden />
        <span className="absolute -bottom-2 right-0 h-4 w-4 translate-x-1/2 rounded-full bg-app" aria-hidden />
      </div>

      {/* Las 5 chances */}
      <div className="border-t-2 border-dashed border-line px-4 py-4">
        <div className="grid grid-cols-5 gap-2">
          {slots.map((c, i) => {
            const st = states[i];
            const meta = SLOT[st] || SLOT.USED;
            const title = c?.raffle?.title ? `${meta.label}: ${c.raffle.title}` : meta.label;
            const body = (
              <div className={cx("relative flex h-16 flex-col items-center justify-center rounded-xl ring-1 text-center", meta.cls)} title={title}>
                <span className="text-[10px] font-semibold uppercase tracking-wide opacity-80">Chance</span>
                <span className="text-lg font-black leading-none">{c?.chanceIndex || i + 1}</span>
                <span className="mt-0.5 text-[10px] font-semibold">{meta.label}</span>
                {!c && (
                  <span className="pointer-events-none absolute inset-0 grid place-items-center text-3xl font-black text-slate-400/70" aria-hidden>
                    ✕
                  </span>
                )}
              </div>
            );
            return (
              <div key={c?.id || `empty-${i}`} className="relative">
                {c?.raffle?.id ? <Link href={`/sorteo/${c.raffle.id}`}>{body}</Link> : body}
                {onDeleteChance && c && st === "AVAILABLE" && (
                  <button
                    type="button"
                    onClick={() => onDeleteChance(c)}
                    disabled={deletingId === c.id}
                    className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-rose-600 text-[11px] text-white shadow disabled:opacity-50"
                    title="Borrar esta chance (superadmin)"
                    aria-label="Borrar chance"
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {slots.some((c) => !c) && (
          <p className="mt-2 text-center text-[11px] text-muted">
            Este ticket vino con {group.chances.length} {group.chances.length === 1 ? "chance" : "chances"}: las tachadas no estaban incluidas en la compra.
          </p>
        )}

        {raffles.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-sm">
            {raffles.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <span className={cx("h-2 w-2 shrink-0 rounded-full", (SLOT[r.state] || SLOT.USED).dot)} />
                <Link href={`/sorteo/${r.id}`} className="min-w-0 truncate text-fg hover:underline">
                  {r.title || "Sorteo"}
                </Link>
                <span className="ml-auto shrink-0 text-xs text-muted">
                  {r.n} {r.n === 1 ? "chance" : "chances"}
                </span>
              </li>
            ))}
          </ul>
        )}

        {group.free > 0 ? (
          <Link
            href="/sorteos"
            className="mt-4 flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-sm font-bold text-amber-950 hover:brightness-105"
          >
            Usar {group.free} {group.free === 1 ? "chance libre" : "chances libres"} →
          </Link>
        ) : (
          <p className="mt-3 text-center text-xs text-muted">
            {playing > 0 ? "Todas las chances están jugando." : won ? "¡Este ticket ganó un sorteo!" : "Ticket usado."}
          </p>
        )}
      </div>
    </article>
  );
}

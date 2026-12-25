"use client";
// Un ticket comprado = 5 chances, dibujado como un ticket de papel: código, fecha y código de barras arriba,
// línea troquelada con muescas y las 5 chances abajo (libre, jugando, ganó, no ganó, no incluida).
import { useState } from "react";
import Link from "next/link";
import { CHANCES_PER_TICKET } from "@/lib/chances";

const cx = (...xs) => xs.filter(Boolean).join(" ");

const LABEL = { AVAILABLE: "Libre", IN_RAFFLE: "Jugando", WINNER: "¡Ganó!", LOST: "No ganó", USED: "Usada", EMPTY: "No incluida" };

const fmtDate = (d) => {
  if (!d) return "";
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? "" : x.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });
};

// Código de barras de adorno, siempre igual para el mismo ticket
function Barcode({ seed }) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const bars = [];
  for (let i = 0; i < 38; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    bars.push(1 + (h % 3));
  }
  return (
    <div className="flex h-11 items-stretch gap-[1.5px]" aria-hidden>
      {bars.map((w, i) => (
        <span key={i} className="bg-black/85" style={{ width: w }} />
      ))}
    </div>
  );
}

function ChanceDot({ n, st }) {
  if (st === "EMPTY")
    return <span className="grid h-7 w-7 place-items-center rounded-full border-2 border-black/25 text-sm font-black text-black/35">✕</span>;
  if (st === "AVAILABLE") return <span className="grid h-7 w-7 place-items-center rounded-full border-2 border-black text-sm font-black text-black">{n}</span>;
  if (st === "IN_RAFFLE") return <span className="grid h-7 w-7 place-items-center rounded-full bg-black text-sm font-black text-white">{n}</span>;
  if (st === "WINNER") return <span className="grid h-7 w-7 place-items-center rounded-full bg-yellow-300 text-sm font-black text-black ring-2 ring-black">★</span>;
  return <span className="grid h-7 w-7 place-items-center rounded-full bg-black/25 text-sm font-black text-black/60">{n}</span>;
}

/**
 * group: { code, createdAt, chances: [...], free, used }
 * displayOf: (chance) => "AVAILABLE" | "IN_RAFFLE" | "WINNER" | "LOST" | "USED"
 */
export default function TicketBundleCard({ group, displayOf, onDeleteChance, deletingId }) {
  const [open, setOpen] = useState(false);
  const slots = [...group.chances];
  while (slots.length < CHANCES_PER_TICKET && group.chances[0]?.bundleCode) slots.push(null); // ticket incompleto
  const states = slots.map((c) => (c ? displayOf(c) : "EMPTY"));
  const won = states.includes("WINNER");
  const done = !states.some((s) => s === "AVAILABLE" || s === "IN_RAFFLE");

  // Sorteos en los que está jugando o jugó (sin repetir)
  const raffles = [];
  const seen = new Set();
  slots.forEach((c, i) => {
    if (!c?.raffle?.id || seen.has(c.raffle.id)) return;
    seen.add(c.raffle.id);
    const n = slots.filter((x) => x?.raffle?.id === c.raffle.id).length;
    raffles.push({ id: c.raffle.id, title: c.raffle.title, n, state: states[i] });
  });
  const inRaffles = raffles.reduce((s, r) => s + r.n, 0);

  const bg = won
    ? "linear-gradient(135deg,#ffd43b,#fab005)"
    : done
      ? "linear-gradient(135deg,#ced4da,#adb5bd)"
      : "linear-gradient(135deg,#ff8a1f,#ff6a00)";

  return (
    <article className="relative drop-shadow-[0_6px_10px_rgba(255,106,0,.18)]">
      <div className="relative overflow-hidden rounded-2xl text-black" style={{ background: bg }}>
        {/* trama de papel */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[.12]"
          style={{ backgroundImage: "repeating-radial-gradient(circle at 70% 30%, #fff 0 1px, transparent 1px 7px)" }}
        />
        {/* Parte de arriba */}
        <div className="relative flex items-start justify-between gap-3 px-5 pb-3 pt-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="text-[11px] font-black tracking-[.35em]">RIFTEA</div>
            <div className="mt-1 truncate font-mono text-xl font-black sm:text-2xl">#{group.code}</div>
            <div className="text-base font-black">
              {group.free} de {group.chances.length} libres
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <div className="text-base font-bold">{fmtDate(group.createdAt)}</div>
            <Barcode seed={group.code} />
          </div>
        </div>

        {/* Troquelado */}
        <div className="relative h-0">
          <div className="mx-6 border-t-[3px] border-dotted border-black/70" />
          <span className="absolute -left-4 top-0 h-8 w-8 -translate-y-1/2 rounded-full bg-app" aria-hidden />
          <span className="absolute -right-4 top-0 h-8 w-8 -translate-y-1/2 rounded-full bg-app" aria-hidden />
        </div>

        {/* Las 5 chances */}
        <div className="relative grid grid-cols-5 gap-1 px-4 pb-2 pt-2.5 sm:px-6">
          {slots.map((c, i) => {
            const st = states[i];
            const body = (
              <div className={cx("flex flex-col items-center gap-0.5 text-center", st === "EMPTY" && "opacity-60")} title={c?.raffle?.title ? `${LABEL[st]}: ${c.raffle.title}` : LABEL[st]}>
                <span className="text-[11px] font-bold">Chance</span>
                <ChanceDot n={c?.chanceIndex || i + 1} st={st} />
                <span className={cx("text-[11px] font-semibold", st === "EMPTY" && "line-through")}>{LABEL[st] || "Usada"}</span>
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
                    className="absolute right-0 top-0 grid h-4 w-4 place-items-center rounded-full bg-rose-700 text-[10px] text-white shadow disabled:opacity-50"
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

        {/* Pie */}
        <div className="relative px-5 pb-3 sm:px-6">
          {group.free > 0 ? (
            <Link href="/sorteos" className="block text-center text-lg font-black hover:underline">
              Usar {group.free} {group.free === 1 ? "chance libre" : "chances libres"} →
            </Link>
          ) : raffles.length > 0 ? (
            <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left">
              <span className="min-w-0 truncate text-lg font-black">{won ? "🏆 " : ""}{raffles[0].title || "Sorteo"}{raffles.length > 1 ? ` +${raffles.length - 1}` : ""}</span>
              <span className="shrink-0 text-base font-semibold">
                {inRaffles} {inRaffles === 1 ? "chance" : "chances"} <span className={cx("inline-block transition", open && "rotate-180")}>⌄</span>
              </span>
            </button>
          ) : (
            <p className="text-center text-sm font-semibold">Ticket usado</p>
          )}
          {open && raffles.length > 0 && (
            <ul className="mt-2 space-y-1 rounded-xl bg-white/35 p-2 text-sm">
              {raffles.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <Link href={`/sorteo/${r.id}`} className="min-w-0 truncate font-semibold hover:underline">
                    {r.title || "Sorteo"}
                  </Link>
                  <span className="ml-auto shrink-0 text-xs">
                    {r.n} {r.n === 1 ? "chance" : "chances"} · {LABEL[r.state]}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {slots.some((c) => !c) && (
            <p className="mt-1 text-center text-[11px] font-medium opacity-80">
              Vino con {group.chances.length} {group.chances.length === 1 ? "chance" : "chances"}: las tachadas no estaban incluidas.
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

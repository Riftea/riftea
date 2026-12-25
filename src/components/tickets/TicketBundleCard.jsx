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
    <div className="flex items-stretch" style={{ height: "6.8cqw", gap: "0.25cqw" }} aria-hidden>
      {bars.map((w, i) => (
        <span key={i} className="bg-black/85" style={{ width: `${w * 0.18}cqw` }} />
      ))}
    </div>
  );
}

function ChanceDot({ n, st }) {
  const base = "grid place-items-center rounded-full font-black leading-none";
  const sz = { width: "4.5cqw", height: "4.5cqw", fontSize: "2.4cqw" };
  if (st === "EMPTY") return <span className={`${base} border-black/25 text-black/35`} style={{ ...sz, borderWidth: "0.35cqw" }}>✕</span>;
  if (st === "AVAILABLE") return <span className={`${base} border-black text-black`} style={{ ...sz, borderWidth: "0.35cqw" }}>{n}</span>;
  if (st === "IN_RAFFLE") return <span className={`${base} bg-black text-white`} style={sz}>{n}</span>;
  if (st === "WINNER") return <span className={`${base} bg-yellow-300 text-black ring-2 ring-black`} style={sz}>★</span>;
  return <span className={`${base} bg-black/25 text-black/60`} style={sz}>{n}</span>;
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

  const fs = (px) => ({ fontSize: `${(px / 660) * 100}cqw` }); // medidas del diseño (ticket de 660 px de ancho)

  return (
    <article className="relative" style={{ containerType: "inline-size" }}>
      <div className="relative overflow-hidden text-black drop-shadow-[0_6px_10px_rgba(255,106,0,.18)]" style={{ background: bg, aspectRatio: "660 / 262", borderRadius: "2.6cqw" }}>
        {/* trama de papel */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[.12]"
          style={{ backgroundImage: "repeating-radial-gradient(circle at 70% 30%, #fff 0 1px, transparent 1px 7px)" }}
        />
        {/* Parte de arriba */}
        <div className="relative flex items-start justify-between" style={{ height: "48%", padding: "3.2cqw 7cqw 0 7cqw", gap: "2cqw" }}>
          <div className="min-w-0">
            <div className="font-black" style={{ ...fs(16), letterSpacing: ".35em" }}>RIFTEA</div>
            <div className="truncate font-mono font-black leading-tight" style={{ ...fs(31), marginTop: "0.6cqw" }}>#{group.code}</div>
            <div className="font-black leading-tight" style={fs(23)}>
              {group.free} de {group.chances.length} libres
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end" style={{ gap: "1.4cqw" }}>
            <div className="font-bold leading-none" style={fs(23)}>{fmtDate(group.createdAt)}</div>
            <Barcode seed={group.code} />
          </div>
        </div>

        {/* Troquelado con muescas */}
        <div className="relative h-0">
          <div className="border-dotted border-black/70" style={{ margin: "0 4.5cqw", borderTopWidth: "0.45cqw" }} />
          <span className="absolute top-0 -translate-y-1/2 rounded-full bg-app" style={{ width: "5.4cqw", height: "5.4cqw", left: "-2.7cqw" }} aria-hidden />
          <span className="absolute top-0 -translate-y-1/2 rounded-full bg-app" style={{ width: "5.4cqw", height: "5.4cqw", right: "-2.7cqw" }} aria-hidden />
        </div>

        {/* Las 5 chances */}
        <div className="relative grid grid-cols-5" style={{ padding: "1.6cqw 7cqw 0" }}>
          {slots.map((c, i) => {
            const st = states[i];
            const body = (
              <div className={cx("flex flex-col items-center text-center", st === "EMPTY" && "opacity-60")} style={{ gap: "0.3cqw" }} title={c?.raffle?.title ? `${LABEL[st]}: ${c.raffle.title}` : LABEL[st]}>
                <span className="font-bold leading-none" style={fs(14)}>Chance</span>
                <ChanceDot n={c?.chanceIndex || i + 1} st={st} />
                <span className={cx("font-semibold leading-none", st === "EMPTY" && "line-through")} style={fs(15)}>{LABEL[st] || "Usada"}</span>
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
        <div className="absolute inset-x-0 bottom-0" style={{ padding: "0 7cqw 2.6cqw" }}>
          {group.free > 0 ? (
            <Link href="/sorteos" className="block text-center font-black leading-none hover:underline" style={fs(24)}>
              Usar {group.free} {group.free === 1 ? "chance libre" : "chances libres"} →
            </Link>
          ) : raffles.length > 0 ? (
            <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left leading-none" style={{ gap: "2cqw" }}>
              <span className="min-w-0 truncate font-black" style={fs(24)}>
                {won ? "🏆 " : ""}
                {raffles[0].title || "Sorteo"}
                {raffles.length > 1 ? ` +${raffles.length - 1}` : ""}
              </span>
              <span className="shrink-0 font-semibold" style={fs(22)}>
                {inRaffles} {inRaffles === 1 ? "chance" : "chances"} <span className={cx("inline-block transition", open && "rotate-180")}>⌄</span>
              </span>
            </button>
          ) : (
            <p className="text-center font-semibold leading-none" style={fs(20)}>Ticket usado</p>
          )}
        </div>
      </div>

      {/* Debajo del ticket: en qué sorteos está y aviso de chances no incluidas */}
      {open && raffles.length > 0 && (
        <ul className="mx-3 -mt-1 space-y-1 rounded-b-xl border border-t-0 border-line bg-card px-3 pb-2 pt-3 text-sm">
          {raffles.map((r) => (
            <li key={r.id} className="flex items-center gap-2">
              <Link href={`/sorteo/${r.id}`} className="min-w-0 truncate font-semibold hover:underline">
                {r.title || "Sorteo"}
              </Link>
              <span className="ml-auto shrink-0 text-xs text-muted">
                {r.n} {r.n === 1 ? "chance" : "chances"} · {LABEL[r.state]}
              </span>
            </li>
          ))}
        </ul>
      )}
      {slots.some((c) => !c) && (
        <p className="mt-1 text-center text-[11px] text-muted">
          Vino con {group.chances.length} {group.chances.length === 1 ? "chance" : "chances"}: las tachadas no estaban incluidas.
        </p>
      )}
    </article>
  );
}

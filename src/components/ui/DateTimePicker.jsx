"use client";
// Selector de fecha y hora simple: tocás el campo y se abre un calendario con la lista de horarios al lado.
// value / onChange en formato "YYYY-MM-DDTHH:mm" (hora Argentina), igual que <input type="datetime-local">.
import { useEffect, useMemo, useRef, useState } from "react";

const DAYS = ["lu", "ma", "mi", "ju", "vi", "sá", "do"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Hoy en Argentina como "YYYY-MM-DD" */
function todayAr() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function formatArDateTime(value) {
  const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}, ${m[4]}:${m[5]}` : "";
}

/**
 * min: "YYYY-MM-DDTHH:mm" o "YYYY-MM-DD" (lo anterior no se puede elegir)
 * step: minutos entre horarios (15 por defecto)
 * defaultTime: horario que se pone al elegir solo el día
 */
export default function DateTimePicker({
  value = "",
  onChange,
  min = "",
  step = 15,
  defaultTime = "20:00",
  placeholder = "Tocá para elegir día y hora",
  disabled = false,
  clearable = true,
  label,
}) {
  const boxRef = useRef(null);
  const timesRef = useRef(null);
  const [open, setOpen] = useState(false);
  const today = todayAr();

  const [vDate, vTime] = value ? value.split("T") : ["", ""];
  const [minDate, minTime] = min ? (min.includes("T") ? min.split("T") : [min, "00:00"]) : ["", "00:00"];

  const start = vDate || (minDate > today ? minDate : today);
  const [view, setView] = useState({ y: +start.slice(0, 4), m: +start.slice(5, 7) - 1 });

  useEffect(() => {
    if (!open) return;
    const s = vDate || (minDate > today ? minDate : today);
    setView({ y: +s.slice(0, 4), m: +s.slice(5, 7) - 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Cerrar al tocar afuera o con Esc
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const times = useMemo(() => {
    const out = [];
    for (let t = 0; t < 24 * 60; t += step) out.push(`${pad(Math.floor(t / 60))}:${pad(t % 60)}`);
    return out;
  }, [step]);

  const timeDisabled = (date, t) => !!minDate && date === minDate && t < minTime;
  const dayDisabled = (date) => !!minDate && (date < minDate || (date === minDate && !times.some((t) => !timeDisabled(date, t))));

  // Llevar a la vista el horario elegido
  useEffect(() => {
    if (!open || !timesRef.current) return;
    const el = timesRef.current.querySelector("[data-sel='1']") || timesRef.current.querySelector("[data-first='1']");
    if (el) timesRef.current.scrollTop = el.offsetTop - timesRef.current.clientHeight / 2 + el.clientHeight / 2;
  }, [open, vDate]);

  function pickDay(date) {
    let t = vTime || defaultTime;
    if (timeDisabled(date, t)) t = times.find((x) => !timeDisabled(date, x)) || t;
    onChange?.(`${date}T${t}`);
  }

  function pickTime(t) {
    const date = vDate || (dayDisabled(today) ? minDate : today);
    if (timeDisabled(date, t)) return;
    onChange?.(`${date}T${t}`);
    setOpen(false);
  }

  // Grilla del mes (arranca en lunes)
  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(view.y, view.m, 1 - lead + i);
    cells.push({ date: ymd(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), other: d.getMonth() !== view.m });
  }
  const canPrev = !minDate || ymd(view.y, view.m, 1) > minDate.slice(0, 8) + "01";
  const move = (k) => setView(({ y, m }) => ({ y: m + k < 0 ? y - 1 : m + k > 11 ? y + 1 : y, m: (m + k + 12) % 12 }));
  const activeDate = vDate;

  return (
    <div ref={boxRef} className="relative">
      {label && <span className="sr-only">{label}</span>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border bg-hover px-4 py-3.5 text-left disabled:opacity-50 ${
          open ? "border-orange-500 ring-2 ring-orange-500" : "border-line"
        }`}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className={value ? "text-fg font-medium" : "text-subtle"}>{value ? formatArDateTime(value) : placeholder}</span>
        <span aria-hidden className="text-lg">🗓</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Elegir día y hora"
          className="absolute left-0 z-50 mt-2 flex w-full min-w-[17rem] sm:w-[22rem] overflow-hidden rounded-2xl border border-line bg-elev text-fg shadow-2xl"
        >
          {/* Calendario */}
          <div className="min-w-0 flex-1 p-2 sm:p-3">
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => move(-1)} disabled={!canPrev} className="h-8 w-8 rounded-lg text-lg hover:bg-hover disabled:opacity-30" aria-label="Mes anterior">‹</button>
              <span className="text-sm font-bold capitalize">{MONTHS[view.m]} {view.y}</span>
              <button type="button" onClick={() => move(1)} className="h-8 w-8 rounded-lg text-lg hover:bg-hover" aria-label="Mes siguiente">›</button>
            </div>
            <div className="grid grid-cols-7 text-center text-[11px] text-muted">
              {DAYS.map((d) => <span key={d} className="py-1">{d}</span>)}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((c) => {
                const off = dayDisabled(c.date);
                const sel = c.date === activeDate;
                return (
                  <button
                    key={c.date}
                    type="button"
                    disabled={off}
                    onClick={() => pickDay(c.date)}
                    className={`h-9 rounded-lg text-[13px] sm:text-sm transition ${
                      sel
                        ? "bg-orange-500 font-bold text-white"
                        : off
                        ? "text-subtle/50 line-through decoration-transparent cursor-not-allowed opacity-40"
                        : `${c.other ? "text-subtle" : "text-fg"} hover:bg-hover`
                    } ${c.date === today && !sel ? "font-extrabold underline underline-offset-4" : ""}`}
                  >
                    {c.day}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between text-xs">
              {clearable && value ? (
                <button type="button" onClick={() => { onChange?.(""); setOpen(false); }} className="text-muted underline hover:text-fg">
                  Borrar
                </button>
              ) : <span />}
              <span className="text-subtle">Hora Argentina</span>
            </div>
          </div>

          {/* Horarios */}
          <div className="w-16 sm:w-20 shrink-0 border-l border-line">
            <div className="border-b border-line py-2 text-center text-xs font-bold">Hora</div>
            <div ref={timesRef} className="h-[17rem] overflow-y-auto overscroll-contain">
              {times.map((t, i) => {
                const date = vDate || today;
                const off = timeDisabled(date, t);
                const sel = vDate && t === vTime;
                const firstOk = !off && (i === 0 || timeDisabled(date, times[i - 1]));
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={off}
                    data-sel={sel ? "1" : undefined}
                    data-first={!vTime && (t === defaultTime || (firstOk && t > defaultTime)) ? "1" : undefined}
                    onClick={() => pickTime(t)}
                    className={`block w-full py-2 text-center text-sm ${
                      sel ? "bg-orange-500 font-bold text-white" : off ? "cursor-not-allowed text-subtle opacity-40" : "hover:bg-hover"
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";
// Arrancar una figurita mal pegada: se raspa con el dedo y se va rompiendo de a poco (queda el papel
// blanco pegoteado y saltan pedacitos). Cuando está casi toda raspada, termina de romperse: no se recupera.
import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sfx";

const W = 300;
const H = 400;
const GRID = 12; // para medir cuánto se raspó, sin leer los píxeles

export default function StickerRipper({ sticker, onDone, onCancel }) {
  const canvasRef = useRef(null);
  const last = useRef(null);
  const cells = useRef(new Set());
  const [pct, setPct] = useState(0);
  const [bits, setBits] = useState([]);
  const [gone, setGone] = useState(false);
  const bitId = useRef(0);

  useEffect(() => {
    const ctx = canvasRef.current.getContext("2d");
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      ctx.drawImage(img, 0, 0, W, H);
    };
    img.onerror = () => {
      ctx.fillStyle = "#e5e7eb";
      ctx.fillRect(0, 0, W, H);
    };
    img.src = sticker.imageUrl;
  }, [sticker.imageUrl]);

  const rip = (x, y, px, py) => {
    const ctx = canvasRef.current.getContext("2d");
    const steps = Math.max(1, Math.hypot(x - px, y - py) / 4);
    for (let s = 0; s <= steps; s++) {
      const cx = px + ((x - px) * s) / steps;
      const cy = py + ((y - py) * s) / steps;
      // arranca un pedazo irregular: se ve el papel blanco de atrás de la figurita, con bordes rotos
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#f4f1ea";
      ctx.beginPath();
      const n = 7;
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2 + Math.random() * 0.6;
        const r = 9 + Math.random() * 11;
        const qx = cx + Math.cos(ang) * r;
        const qy = cy + Math.sin(ang) * r;
        if (k) ctx.lineTo(qx, qy);
        else ctx.moveTo(qx, qy);
      }
      ctx.closePath();
      ctx.fill();
      // fibras del papel
      ctx.strokeStyle = "rgba(200,190,170,.6)";
      ctx.lineWidth = 0.6;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(cx + (Math.random() - 0.5) * 18, cy + (Math.random() - 0.5) * 18);
        ctx.lineTo(cx + (Math.random() - 0.5) * 22, cy + (Math.random() - 0.5) * 22);
        ctx.stroke();
      }
      const gx = Math.floor((cx / W) * GRID);
      const gy = Math.floor((cy / H) * GRID);
      cells.current.add(`${gx},${gy}`);
    }
  };

  const pos = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  const finish = () => {
    setGone(true);
    for (let k = 0; k < 6; k++) setTimeout(() => sfx.rip(), k * 60);
    try {
      navigator.vibrate?.([30, 40, 30, 40, 80]);
    } catch {}
    setTimeout(onDone, 900);
  };

  const onDown = (e) => {
    if (gone) return;
    canvasRef.current.setPointerCapture?.(e.pointerId);
    last.current = pos(e);
  };
  const onMove = (e) => {
    if (!last.current || gone) return;
    const p = pos(e);
    const dist = Math.hypot(p.x - last.current.x, p.y - last.current.y);
    if (dist < 3) return;
    rip(p.x, p.y, last.current.x, last.current.y);
    if (Math.random() < 0.5) sfx.rip();
    try {
      navigator.vibrate?.(6);
    } catch {}
    const colors = ["#ffffff", "#f4f1ea", "#ff922b", "#4dabf7", "#ffd43b"];
    const nb = Array.from({ length: 2 }, () => ({
      id: ++bitId.current,
      x: p.sx,
      y: p.sy,
      dx: (Math.random() - 0.5) * 80,
      r: Math.random() * 400 - 200,
      w: 4 + Math.random() * 6,
      h: 3 + Math.random() * 5,
      c: colors[Math.floor(Math.random() * colors.length)],
    }));
    setBits((b) => [...b.slice(-40), ...nb]);
    setTimeout(() => setBits((b) => b.filter((q) => !nb.includes(q))), 800);
    last.current = p;
    const v = Math.min(1, cells.current.size / (GRID * GRID * 0.72));
    setPct(v);
    if (v >= 1) finish();
  };
  const onUp = () => (last.current = null);

  return (
    <div className="fixed inset-0 z-[97] flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-xs text-center text-white">
        <p className="text-lg font-black">{gone ? "Se rompió" : `Raspala para arrancar la #${sticker.number}`}</p>
        <p className="mb-3 text-xs text-white/70">{gone ? "Esa ya no se recupera." : "Se va rompiendo de a poco y no se recupera."}</p>
        <div className={`relative mx-auto aspect-[3/4] w-[min(300px,75vw)] ${gone ? "rf-crumble" : ""}`}>
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            className="h-full w-full touch-none rounded-xl shadow-2xl"
          />
          {bits.map((b) => (
            <span key={b.id} className="rf-chip pointer-events-none absolute" style={{ left: b.x, top: b.y, width: b.w, height: b.h, background: b.c, "--dx": `${b.dx}px`, "--rot": `${b.r}deg` }} />
          ))}
        </div>
        {!gone && (
          <>
            <div className="mx-auto mt-3 h-1.5 w-40 overflow-hidden rounded-full bg-white/20">
              <div className="h-full bg-red-500" style={{ width: `${Math.round(pct * 100)}%` }} />
            </div>
            <button onClick={onCancel} className="mt-3 text-sm text-white/80 underline">
              Dejarla así
            </button>
          </>
        )}
      </div>
      <style>{`
.rf-chip{border-radius:1px;animation:rfChip .8s cubic-bezier(.2,.7,.4,1) forwards}
@keyframes rfChip{0%{transform:translate(0,0) rotate(0);opacity:1}35%{transform:translate(calc(var(--dx)*.5),-40px) rotate(calc(var(--rot)*.5))}100%{transform:translate(var(--dx),120px) rotate(var(--rot));opacity:0}}
.rf-crumble{animation:rfCrumble .9s ease-in forwards}
@keyframes rfCrumble{0%{transform:none;opacity:1}30%{transform:rotate(-3deg) scale(1.02)}100%{transform:translateY(160px) rotate(14deg) scale(.7);opacity:0}}
`}</style>
    </div>
  );
}

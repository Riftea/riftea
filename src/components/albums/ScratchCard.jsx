"use client";
// Raspadita: capa plateada granulosa que se raspa con el dedo (con ruido de raspado y polvito que cae).
// Abajo está el premio: un código de un solo uso para desbloquear un juego.
import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sfx";

const W = 300;
const H = 190;

function paintFoil(ctx) {
  // Base metálica
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#9ea4ad");
  g.addColorStop(0.35, "#e3e6ea");
  g.addColorStop(0.5, "#b8bdc5");
  g.addColorStop(0.7, "#eef0f3");
  g.addColorStop(1, "#8e949d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Grano áspero
  const id = ctx.getImageData(0, 0, W, H);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 70;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(id, 0, 0);
  // Rayitas del metal
  ctx.globalAlpha = 0.18;
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = Math.random() > 0.5 ? "#fff" : "#5f656e";
    ctx.lineWidth = Math.random() * 1.2;
    const x = Math.random() * W;
    const y = Math.random() * H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 8 + Math.random() * 30, y + (Math.random() - 0.5) * 3);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Leyenda
  ctx.fillStyle = "rgba(60,64,72,.75)";
  ctx.font = "900 22px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("RASPÁ ACÁ", W / 2, H / 2 - 4);
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.fillText("con el dedo", W / 2, H / 2 + 16);
  // Monedita de adorno
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = "rgba(70,74,82,.25)";
    ctx.beginPath();
    ctx.arc(14 + (i % 7) * 46, i < 7 ? 16 : H - 16, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

export default function ScratchCard({ prize, onClose }) {
  const canvasRef = useRef(null);
  const last = useRef(null);
  const [done, setDone] = useState(false);
  const [dust, setDust] = useState([]);
  const [redeem, setRedeem] = useState(null); // null | "busy" | "ok" | error
  const [copied, setCopied] = useState(false);
  const dustId = useRef(0);
  const checks = useRef(0);

  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    paintFoil(ctx);
  }, []);

  const scratchAt = (x, y, px, py) => {
    const ctx = canvasRef.current.getContext("2d", { willReadFrequently: true });
    ctx.globalCompositeOperation = "destination-out";
    // Pincel irregular: muchos puntitos alrededor del trazo, como una moneda que raspa
    const steps = Math.max(1, Math.hypot(x - px, y - py) / 3);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = px + (x - px) * t;
      const cy = py + (y - py) * t;
      for (let k = 0; k < 6; k++) {
        const r = 3 + Math.random() * 9;
        ctx.beginPath();
        ctx.arc(cx + (Math.random() - 0.5) * 22, cy + (Math.random() - 0.5) * 22, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = "source-over";
  };

  const pos = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  const checkCleared = () => {
    const ctx = canvasRef.current.getContext("2d", { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, W, H).data;
    let clear = 0;
    let total = 0;
    for (let i = 3; i < d.length; i += 4 * 16) {
      total++;
      if (d[i] < 40) clear++;
    }
    if (clear / total > 0.55) {
      setDone(true);
      sfx.win();
      try {
        navigator.vibrate?.([60, 40, 120, 40, 200]);
      } catch {}
    }
  };

  const onDown = (e) => {
    if (done) return;
    canvasRef.current.setPointerCapture?.(e.pointerId);
    last.current = pos(e);
  };
  const onMove = (e) => {
    if (!last.current || done) return;
    const p = pos(e);
    const dist = Math.hypot(p.x - last.current.x, p.y - last.current.y);
    if (dist < 2) return;
    scratchAt(p.x, p.y, last.current.x, last.current.y);
    sfx.scratch(Math.min(1.4, dist / 12));
    try {
      navigator.vibrate?.(5);
    } catch {}
    // polvito plateado
    const nd = Array.from({ length: 3 }, () => ({ id: ++dustId.current, x: p.sx, y: p.sy, dx: (Math.random() - 0.5) * 40, s: 2 + Math.random() * 3 }));
    setDust((q) => [...q.slice(-50), ...nd]);
    setTimeout(() => setDust((q) => q.filter((z) => !nd.includes(z))), 700);
    last.current = p;
    if (++checks.current % 8 === 0) checkCleared();
  };
  const onUp = () => {
    last.current = null;
    if (!done) checkCleared();
  };

  async function redeemNow() {
    setRedeem("busy");
    const r = await fetch(`/api/products/${prize.productId}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: prize.code }),
    }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setRedeem(r?.ok ? "ok" : j?.error || "No se pudo canjear");
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="rf-scratch-in w-full max-w-sm rounded-3xl bg-gradient-to-br from-[#16275e] via-[#233f8f] to-[#16275e] p-5 text-center text-white shadow-2xl ring-2 ring-[#ffd43b]/60">
        <div className="text-[11px] font-black tracking-[.3em] text-[#ffd43b]">RASPADITA RIFTEA</div>
        <div className="mt-1 text-xl font-black">{done ? "¡Ganaste un juego!" : "Raspá y descubrí tu premio"}</div>

        <div className="relative mx-auto mt-4 overflow-hidden rounded-2xl" style={{ width: "100%", maxWidth: W, aspectRatio: `${W} / ${H}` }}>
          {/* Premio */}
          <div className="absolute inset-0 flex items-center gap-3 bg-white p-3 text-left text-zinc-900">
            {prize.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={prize.coverUrl} alt="" className="h-full w-[36%] rounded-lg object-cover" />
            ) : (
              <div className="grid h-full w-[36%] place-items-center rounded-lg bg-orange-100 text-4xl">🎮</div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-wider text-orange-600">Código para</div>
              <div className="line-clamp-2 text-base font-black leading-tight">{prize.title}</div>
              <div className="mt-2 rounded-lg border-2 border-dashed border-orange-400 bg-orange-50 px-2 py-1 text-center font-mono text-[15px] font-black tracking-wider">{prize.code}</div>
            </div>
          </div>
          {/* Capa para raspar */}
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            className={`absolute inset-0 h-full w-full cursor-pointer touch-none transition-opacity duration-700 ${done ? "pointer-events-none opacity-0" : ""}`}
          />
          {dust.map((z) => (
            <span key={z.id} className="rf-dust pointer-events-none absolute rounded-full bg-[#c9ced6]" style={{ left: z.x, top: z.y, width: z.s, height: z.s, "--dx": `${z.dx}px` }} />
          ))}
        </div>

        {done ? (
          <div className="mt-4 space-y-2">
            {redeem === "ok" ? (
              <a href={`/marketplace/${prize.productId}`} className="block rounded-xl bg-[#c6f432] py-3 text-lg font-black text-zinc-900">
                ▶ ¡Ya es tuyo! Ir a jugar
              </a>
            ) : (
              <button onClick={redeemNow} disabled={redeem === "busy"} className="w-full rounded-xl bg-orange-500 py-3 text-lg font-black text-white disabled:opacity-60">
                {redeem === "busy" ? "Canjeando…" : "🔓 Canjear ahora"}
              </button>
            )}
            {redeem && redeem !== "ok" && redeem !== "busy" && <p className="text-sm text-red-300">{redeem}</p>}
            <button
              onClick={() => {
                navigator.clipboard?.writeText(prize.code).then(() => setCopied(true)).catch(() => {});
              }}
              className="w-full rounded-xl border border-white/30 py-2 text-sm font-bold"
            >
              {copied ? "✓ Código copiado" : "Copiar código (para regalarlo)"}
            </button>
            <p className="text-[11px] text-white/70">Sirve una sola vez. También te lo dejamos en las notificaciones.</p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-white/70">Pasá el dedo fuerte por la parte plateada</p>
        )}
        <button onClick={onClose} className="mt-3 text-sm font-semibold text-white/80 underline">
          {done ? "Seguir" : "Raspar después"}
        </button>
      </div>
      <style>{`
.rf-scratch-in{animation:rfScIn .5s cubic-bezier(.2,1.3,.4,1)}
@keyframes rfScIn{from{transform:scale(.6) rotate(-6deg);opacity:0}to{transform:none;opacity:1}}
.rf-dust{animation:rfDust .7s ease-in forwards}
@keyframes rfDust{to{transform:translate(var(--dx),60px);opacity:0}}
`}</style>
    </div>
  );
}

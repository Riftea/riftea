"use client";
// Raspadita: capa plateada granulosa que se raspa con el dedo (con ruido de raspado y polvito que cae).
// Abajo está el premio: un código de un solo uso para desbloquear un juego.
import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sfx";

const W = 236;
const H = 214;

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
  ctx.font = "900 24px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("RASPÁ ACÁ", W / 2, H / 2 - 4);
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.fillText("con el dedo", W / 2, H / 2 + 16);
  // Monedita de adorno
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = "rgba(70,74,82,.25)";
    ctx.beginPath();
    ctx.arc(14 + (i % 7) * 35, i < 7 ? 16 : H - 16, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Fondo de figurita (rayos) con marco, como las del álbum
function StickerFrame({ children, band }) {
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[inherit]" style={{ background: "repeating-conic-gradient(from 0deg at 50% 45%, #2b4bb0 0 10deg, #1c3380 10deg 20deg)" }}>
      <div className="absolute inset-[4%] rounded-[10%/7.5%] border-[3px] border-[#c0c6cf]" />
      {children}
      <div className="absolute inset-x-[7%] bottom-[5%] rounded-md border-2 border-zinc-900 bg-white py-[3%] text-center">{band}</div>
    </div>
  );
}

const foilBg = { background: "linear-gradient(135deg,#9ea4ad,#eef0f3 35%,#b8bdc5 55%,#e3e6ea 75%,#8e949d)" };

export function ScratchFace({ small }) {
  return (
    <StickerFrame
      band={
        <>
          <div className={`font-black leading-none text-zinc-900 ${small ? "text-[9px]" : "text-base"}`}>Raspadita</div>
          <div className={`font-bold uppercase tracking-wider text-zinc-500 ${small ? "text-[5px]" : "text-[10px]"}`}>código de juego</div>
        </>
      }
    >
      <div className="absolute inset-x-[12%] top-[12%] bottom-[30%] grid place-items-center rounded-lg shadow-inner" style={foilBg}>
        <span className={`font-black text-zinc-600 ${small ? "text-[10px]" : "text-xl"}`}>RASPÁ</span>
      </div>
      <span className="rf-shine pointer-events-none absolute inset-0" />
    </StickerFrame>
  );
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
      <div className="rf-scratch-in w-full max-w-[320px] text-center text-white">
        <div className="text-[11px] font-black tracking-[.3em] text-[#ffd43b]">FIGURITA RASPADITA</div>
        <div className="mb-3 mt-1 text-xl font-black">{done ? "¡Ganaste un juego!" : "Raspá y descubrí tu premio"}</div>

        {/* La figurita */}
        <div className="relative mx-auto aspect-[3/4] w-[min(300px,80vw)] rounded-[14px] shadow-[0_0_0_3px_#c0c6cf,0_25px_50px_-12px_rgba(0,0,0,.8)]">
          <StickerFrame
            band={
              <>
                <div className="text-lg font-black leading-none text-zinc-900">Raspadita</div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">código de juego · Riftea</div>
              </>
            }
          >
            {/* zona del premio, tapada por la capa para raspar */}
            <div className="absolute inset-x-[10%] top-[9%] overflow-hidden rounded-xl bg-white" style={{ aspectRatio: `${W} / ${H}` }}>
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2 text-zinc-900">
                {prize.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={prize.coverUrl} alt="" className="h-[46%] rounded-md object-cover shadow" />
                ) : (
                  <div className="text-5xl">🎮</div>
                )}
                <div className="line-clamp-1 text-sm font-black leading-tight">{prize.title}</div>
                <div className="rounded-md border-2 border-dashed border-orange-400 bg-orange-50 px-2 py-0.5 font-mono text-[14px] font-black tracking-wider">{prize.code}</div>
              </div>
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
            {done && <span className="rf-shine pointer-events-none absolute inset-0" />}
          </StickerFrame>
        </div>

        {done ? (
          <div className="mx-auto mt-4 max-w-[300px] space-y-2">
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
          <p className="mt-4 text-xs text-white/70">Pasá el dedo fuerte por la parte plateada</p>
        )}
        <button onClick={onClose} className="mt-3 text-sm font-semibold text-white/80 underline">
          {done ? "Seguir" : "Raspar después"}
        </button>
      </div>
      <style>{`
.rf-scratch-in{animation:rfScIn .5s cubic-bezier(.2,1.3,.4,1)}
@keyframes rfScIn{from{transform:scale(.6) rotate(-6deg);opacity:0}to{transform:none;opacity:1}}
.rf-shine{background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.55) 45%,transparent 60%);background-size:250% 100%;animation:rfShineS 2.4s linear infinite}
@keyframes rfShineS{0%{background-position:150% 0}100%{background-position:-100% 0}}
.rf-dust{animation:rfDust .7s ease-in forwards}
@keyframes rfDust{to{transform:translate(var(--dx),60px);opacity:0}}
`}</style>
    </div>
  );
}

"use client";
// Abrir un sobre a mano: el sobre se inclina con el dedo/mouse, se rasga deslizando por la línea de arriba,
// sale una luz y las figuritas quedan boca abajo. Se dan vuelta tocándolas, una por una; las raras brillan
// en celeste y las legendarias explotan en dorado.
import { useCallback, useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sfx";
import ScratchCard, { ScratchFace } from "@/components/albums/ScratchCard";

const RAR = {
  COMMON: { label: "Común", glow: "rgba(255,255,255,.55)", ring: "#ffffff" },
  RARE: { label: "Rara", glow: "rgba(116,192,252,.9)", ring: "#74c0fc" },
  LEGENDARY: { label: "Legendaria", glow: "rgba(255,212,59,1)", ring: "#ffd43b" },
};

// Borde de abajo dentado e irregular (papel roto) para clip-path
function jagPoly(w, h, step) {
  const pts = ["0px 0px", `${w}px 0px`];
  let x = w;
  let i = 0;
  while (x > 0) {
    const y = h - (i % 2 ? 0 : 3 + ((i * 7919) % 5));
    pts.push(`${Math.max(0, x).toFixed(1)}px ${y}px`);
    x -= step - 2 + ((i * 31) % 5);
    i++;
  }
  pts.push(`0px ${h - 2}px`);
  return `polygon(${pts.join(",")})`;
}

// Tira rota hecha de tramitos encadenados: cada uno gira un poco más que el anterior y así se enrolla
// como papel. dir=1: lo roto queda a la izquierda del punto de rotura; -1: a la derecha.
function CurlSegments({ total, seg, h, dir, bend, bgAt, front, shine }) {
  const n = Math.max(1, Math.ceil(total / seg));
  const build = (i) => {
    if (i >= n) return null;
    const w = Math.min(seg, total - i * seg);
    const x = dir > 0 ? front - (i + 1) * seg + (seg - w) : front + i * seg; // posición original en la tira
    const shade = Math.min(0.85, i * 0.05 + bend * 0.02);
    return (
      <div
        className="absolute top-0"
        style={{
          width: w,
          height: h,
          [dir > 0 ? "right" : "left"]: i === 0 ? 0 : "100%",
          transformOrigin: dir > 0 ? "100% 100%" : "0% 100%",
          transform: `rotate(${dir * bend}deg)`,
        }}
      >
        <div
          className="absolute inset-0"
          style={{ ...bgAt(x), clipPath: `polygon(0 0,100% 0,100% ${h - (i % 2 ? 1 : 4)}px,50% ${h - (i % 2 ? 4 : 0)}px,0 ${h - (i % 2 ? 2 : 3)}px)` }}
        >
          {/* al curvarse se ve el dorso plateado */}
          <div className="absolute inset-0" style={{ background: `linear-gradient(to top, rgba(225,231,242,${shade}), rgba(225,231,242,${shade * 0.35}))` }} />
          <div className="absolute inset-0 mix-blend-overlay" style={shine} />
        </div>
        {build(i + 1)}
      </div>
    );
  };
  return build(0);
}

const buzz = (p) => {
  try {
    navigator.vibrate?.(p);
  } catch {}
};

export default function PackOpener({ albumTitle = "Riftea Arcade", art = null, packImg = null, onOpen, onDone, remaining = 0 }) {
  // Medidas del sobre: el ilustrado respeta la proporción de la imagen
  const PW = packImg ? 300 : 280;
  const PH = packImg ? 400 : 420;
  const LINE = packImg ? 34 : 64; // dónde se rasga
  const img = (y) => ({ backgroundImage: `url(${packImg})`, backgroundSize: `${PW}px ${PH}px`, backgroundPosition: `0 ${-y}px` });
  const artBg = art ? { backgroundImage: `url(${art})`, backgroundSize: "cover", backgroundPosition: "center bottom" } : null;
  // fase: pack -> tearing -> burst -> cards -> done
  const [phase, setPhase] = useState("pack");
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [tear, setTear] = useState(0); // 0..1
  const [tearDir, setTearDir] = useState(1);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState("");
  const [flipped, setFlipped] = useState([]);
  const [flash, setFlash] = useState(null);
  const packRef = useRef(null);
  const drag = useRef(null);
  const resultP = useRef(null);
  const [bits, setBits] = useState([]);
  const [scratchOpen, setScratchOpen] = useState(false);
  const [confetti, setConfetti] = useState([]);
  const bitId = useRef(0);
  // Pedacitos de papel que saltan al romper
  const spawnBits = (x) => {
    const colors = ["#e9edf5", "#c9d3e6", "#ffd43b", "#3b5bdb", "#ffffff"];
    const nb = Array.from({ length: 4 }, () => ({
      id: ++bitId.current,
      x: x + (Math.random() * 10 - 5),
      dx: (Math.random() * 2 - 1) * 60,
      dy: -30 - Math.random() * 70,
      r: Math.random() * 540 - 270,
      w: 3 + Math.random() * 5,
      h: 2 + Math.random() * 4,
      c: colors[Math.floor(Math.random() * colors.length)],
    }));
    setBits((b) => [...b.slice(-40), ...nb]);
    setTimeout(() => setBits((b) => b.filter((q) => !nb.includes(q))), 800);
  };

  // Inclinación del sobre siguiendo el puntero
  const onMove = (e) => {
    const el = packRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * 2 - 1;
    const py = ((e.clientY - r.top) / r.height) * 2 - 1;
    setTilt({ x: Math.max(-1, Math.min(1, px)), y: Math.max(-1, Math.min(1, py)) });
    if (drag.current) {
      const dx = (e.clientX - drag.current.x) * drag.current.dir;
      const p = Math.max(0, Math.min(1, dx / (r.width * 0.9)));
      if (p > drag.current.max + 0.045) {
        drag.current.max = p;
        buzz(10);
        sfx.rip();
        spawnBits(drag.current.dir > 0 ? p * r.width : r.width - p * r.width);
      }
      setTear(p);
      if (p >= 0.92) finishTear();
    }
  };

  const onDown = (e) => {
    if (phase !== "pack" && phase !== "tearing") return;
    const el = packRef.current;
    const r = el.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (y > 0.42) return; // hay que agarrar la parte de arriba
    const fromRight = e.clientX - r.left > r.width / 2;
    drag.current = { x: e.clientX, dir: fromRight ? -1 : 1, max: 0 };
    setTearDir(fromRight ? -1 : 1);
    setPhase("tearing");
    el.setPointerCapture?.(e.pointerId);
    // Pedimos las figuritas ya, así están listas al terminar de rasgar
    if (!resultP.current) resultP.current = onOpen().catch((e2) => ({ error: e2?.message || "No se pudo abrir" }));
  };

  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    if (phase === "tearing" && tear < 0.92) {
      setTear(0);
      setPhase("pack");
    }
  };

  const finishTear = useCallback(async () => {
    if (!drag.current) return;
    drag.current = null;
    setTear(1);
    setPhase("burst");
    sfx.pop();
    buzz([30, 40, 60]);
    const res = await (resultP.current || onOpen());
    if (!res || res.error) {
      setErr(res?.error || "No se pudo abrir");
      setPhase("pack");
      setTear(0);
      resultP.current = null;
      return;
    }
    setResult(res);
    setTimeout(() => {
      setPhase("cards");
      const n = res.stickers.length + (res.scratch ? 1 : 0);
      for (let k = 0; k < n; k++) setTimeout(() => sfx.whoosh(), 750 + k * 450);
    }, 1000);
  }, [onOpen]);

  // Si se va el puntero de la ventana, soltamos
  useEffect(() => {
    const up = () => onUp();
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  });

  const party = (n = 70) => {
    const cs = ["#ffd43b", "#ff6b00", "#4dabf7", "#69db7c", "#f783ac", "#ffffff"];
    const list = Array.from({ length: n }, (_, k) => ({
      id: Date.now() + k,
      x: Math.random() * 100,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 10,
      c: cs[k % cs.length],
      d: Math.random() * 400,
      t: 1600 + Math.random() * 1400,
      s: (Math.random() - 0.5) * 160,
      r: Math.random() * 900 - 450,
    }));
    setConfetti(list);
    setTimeout(() => setConfetti([]), 3400);
  };

  const cards = result ? [...result.stickers, ...(result.scratch ? [{ scratch: true }] : [])] : [];

  const flip = (i) => {
    if (flipped.includes(i) || !result) return;
    const s = cards[i];
    if (s.scratch) {
      setFlipped((f) => [...f, i]);
      sfx.flip();
      setTimeout(() => sfx.rare(), 250);
      buzz([40, 30, 80]);
      setTimeout(() => setScratchOpen(true), 1100);
      return;
    }
    setFlipped((f) => [...f, i]);
    sfx.flip();
    if (s.rarity === "LEGENDARY") {
      setTimeout(() => sfx.legendary(), 250);
      setTimeout(() => party(90), 300);
      setFlash("gold");
      buzz([60, 40, 120, 40, 200]);
      setTimeout(() => setFlash(null), 1300);
    } else if (s.rarity === "RARE") {
      setTimeout(() => sfx.rare(), 250);
      setFlash("blue");
      buzz([40, 30, 80]);
      setTimeout(() => setFlash(null), 900);
    } else buzz(25);
  };

  const allFlipped = result && flipped.length >= cards.length;
  useEffect(() => {
    if (!allFlipped) return;
    setTimeout(() => {
      setPhase("done");
      if (result?.completed) {
        sfx.win();
        party(120);
      }
    }, 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFlipped]);

  const tiltStyle = {
    transform: `perspective(800px) rotateY(${tilt.x * 22}deg) rotateX(${-tilt.y * 16}deg)`,
  };
  const shineStyle = {
    background: `radial-gradient(circle at ${50 + tilt.x * 40}% ${50 + tilt.y * 40}%, rgba(255,255,255,.55), rgba(255,255,255,0) 45%),
      linear-gradient(${110 + tilt.x * 40}deg, rgba(255,0,128,.18), rgba(255,200,0,.18), rgba(0,255,200,.18), rgba(120,80,255,.2))`,
  };

  return (
    <div className="rf-pack-stage relative mx-auto flex min-h-[560px] w-full max-w-md select-none flex-col items-center justify-center" style={{ touchAction: "none" }}>
      {scratchOpen && result?.scratch && <ScratchCard prize={result.scratch} onClose={() => setScratchOpen(false)} />}
      {/* Papelitos de festejo */}
      {confetti.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
          {confetti.map((c) => (
            <span key={c.id} className="rf-conf absolute top-[-20px] block" style={{ left: `${c.x}%`, width: c.w, height: c.h, background: c.c, animationDelay: `${c.d}ms`, animationDuration: `${c.t}ms`, "--sway": `${c.s}px`, "--rot": `${c.r}deg` }} />
          ))}
        </div>
      )}
      {/* Destello de rareza en toda la pantalla */}
      {flash && <div className={`pointer-events-none fixed inset-0 z-50 rf-flash-${flash}`} />}

      {/* ---------- SOBRE ---------- */}
      {(phase === "pack" || phase === "tearing" || phase === "burst") && (
        <div className="flex flex-col items-center">
          <div
            ref={packRef}
            onPointerMove={onMove}
            onPointerDown={onDown}
            onPointerLeave={() => !drag.current && setTilt({ x: 0, y: 0 })}
            className={`relative ${phase === "burst" ? "rf-squash" : "rf-float"}`}
            style={{ width: PW, height: PH, ...tiltStyle, transformStyle: "preserve-3d", transition: drag.current ? "none" : "transform .25s ease-out" }}
          >
            {/* luz que sale de adentro */}
            {phase === "burst" && <div className="rf-glow pointer-events-none absolute z-[1]" style={{ left: 20, right: 20, top: (packImg ? LINE : 70) - 18, height: 36 }} />}

            {/* Cuerpo del sobre */}
            {packImg ? (
              <div className="absolute inset-x-0 bottom-0 overflow-hidden shadow-[0_30px_60px_-15px_rgba(0,0,0,.7)]" style={{ top: LINE, ...img(LINE) }}>
                <div className="absolute inset-0 mix-blend-overlay" style={shineStyle} />
                {/* volumen: bordes que se hunden, brillo de plástico que sigue la inclinación */}
                <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(130% 90% at 50% 42%, transparent 50%, rgba(0,0,0,.45))" }} />
                <div className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-black/40 via-white/10 to-transparent" />
                <div className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-black/45 via-white/10 to-transparent" />
                <div
                  className="pointer-events-none absolute inset-y-0 w-24 mix-blend-screen"
                  style={{ left: `${30 + tilt.x * 45}%`, background: "linear-gradient(90deg,transparent,rgba(255,255,255,.28),transparent)", transform: "skewX(-12deg)" }}
                />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-white/15 to-transparent" />
              </div>
            ) : (
            <div className="absolute inset-x-0 bottom-0 top-[64px] overflow-hidden rounded-b-[22px] shadow-[0_30px_60px_-15px_rgba(0,0,0,.6)]">
              {art ? (
                <div className="absolute inset-0" style={artBg} />
              ) : (
                <>
                  <div className="absolute inset-0 bg-gradient-to-br from-[#ff6b00] via-[#f03e3e] to-[#7048e8]" />
                  <div className="absolute inset-0 opacity-30 rf-pattern" />
                </>
              )}
              <div className="absolute inset-0 mix-blend-overlay" style={shineStyle} />
              {/* forma de almohadita: bordes más oscuros, centro con luz */}
              <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(120% 85% at 50% 45%, transparent 55%, rgba(0,0,0,.38))" }} />
              <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-white/35 to-transparent" />
              <div className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-black/30 to-transparent" />
              {art ? (
                <div />
              ) : (
              <div className="relative flex h-full flex-col items-center justify-center px-6 text-center text-white">
                <div className="text-[11px] font-black tracking-[0.35em] opacity-90">RIFTEA</div>
                <div className="mt-1 text-4xl font-black leading-none drop-shadow-[0_3px_0_rgba(0,0,0,.35)]">SOBRE</div>
                <div className="text-4xl font-black leading-none text-[#ffd43b] drop-shadow-[0_3px_0_rgba(0,0,0,.35)]">SORPRESA</div>
                <div className="mt-5 grid h-24 w-24 place-items-center rounded-full bg-white/15 ring-4 ring-white/40 backdrop-blur-sm">
                  <span className="text-5xl">🎁</span>
                </div>
                <div className="mt-5 rounded-full bg-black/30 px-3 py-1 text-xs font-bold">3 figuritas · {albumTitle}</div>
              </div>
              )}
              {/* dientes de abajo */}
              <div className="absolute inset-x-0 bottom-0 h-3 rf-teeth" />
            </div>
            )}

            {/* Tira de arriba: se va rompiendo detrás del dedo. La parte rota se levanta desde el punto
                de rotura, con borde dentado irregular, y quedan pedacitos volando */}
            {(() => {
              const SH = packImg ? LINE : 70;
              const tw = Math.max(0, Math.min(1, tear)) * PW; // ancho ya roto
              const startLeft = tearDir > 0;
              const front = startLeft ? tw : PW - tw; // dónde está la rotura
              const stripBg = (x) =>
                packImg
                  ? { ...img(0), backgroundPosition: `${-x}px 0` }
                  : { background: art ? "linear-gradient(90deg,#16275e,#233f8f,#16275e)" : "linear-gradient(90deg,#ff922b,#ff6b6b,#9775fa)", backgroundSize: `${PW}px 100%`, backgroundPosition: `${-x}px 0` };
              const flying = phase === "burst";
              return (
                <>
                  {/* parte rota: se curva como papel, enrollándose desde el punto de rotura */}
                  {tw > 0 && !flying && (
                    <div className="absolute top-0 z-[3]" style={{ left: front, height: SH, width: 0, filter: "drop-shadow(0 4px 4px rgba(0,0,0,.35))" }}>
                      <CurlSegments
                        total={tw}
                        seg={12}
                        h={SH}
                        dir={startLeft ? 1 : -1}
                        bend={1.5 + tear * 7.5}
                        bgAt={(x) => stripBg(x)}
                        front={front}
                        shine={shineStyle}
                      />
                    </div>
                  )}
                  {/* al terminar, la tira entera sale volando */}
                  {flying && (
                    <div
                      className="absolute left-0 top-0 z-[3]"
                      style={{
                        height: SH,
                        width: PW,
                        clipPath: jagPoly(PW, SH, 7),
                        transformOrigin: startLeft ? "100% 100%" : "0% 100%",
                        "--d": tearDir,
                        animation: "rfStripFall 1.3s cubic-bezier(.35,0,.65,1) forwards",
                        filter: "drop-shadow(0 6px 6px rgba(0,0,0,.35))",
                        ...stripBg(0),
                      }}
                    />
                  )}
                  {/* parte todavía sana */}
                  {!flying && tw < PW && (
                    <div
                      className={`absolute top-0 overflow-hidden ${packImg ? "" : startLeft ? "rounded-tr-[22px]" : "rounded-tl-[22px]"}`}
                      style={{ height: SH, width: PW - tw, left: startLeft ? tw : 0, ...stripBg(startLeft ? tw : 0) }}
                    >
                      <div className="absolute inset-0 mix-blend-overlay" style={shineStyle} />
                      {!packImg && art && <div className="absolute top-[24px] whitespace-nowrap text-[11px] font-black tracking-[.25em] text-[#ffd43b]" style={{ left: 66 - (startLeft ? tw : 0) }}>SOBRE · 3 FIGURITAS</div>}
                    </div>
                  )}
                  {/* borde rasgado que queda en el cuerpo */}
                  {tw > 0 && !flying && (
                    <div className="rf-torn absolute z-[2] h-[7px]" style={{ top: SH - 3, width: tw, left: startLeft ? 0 : front }} />
                  )}
                  {/* línea punteada en lo que falta rasgar */}
                  {!flying && (
                    <div
                      className="absolute h-0 border-t-[3px] border-dashed border-white/80"
                      style={{ top: LINE, left: startLeft ? Math.max(12, tw) : 12, right: startLeft ? 12 : Math.max(12, tw) }}
                    />
                  )}
                  {/* chispa en el punto de rotura */}
                  {phase === "tearing" && tw > 0 && (
                    <div className="pointer-events-none absolute z-[4] h-5 w-5 rounded-full bg-white blur-[3px]" style={{ top: SH - 10, left: front - 10, boxShadow: "0 0 18px 8px rgba(255,255,255,.8)" }} />
                  )}
                  {bits.map((b) => (
                    <span
                      key={b.id}
                      className="rf-bit pointer-events-none absolute z-[4]"
                      style={{ top: SH - 4, left: b.x, background: b.c, "--dx": `${b.dx}px`, "--dy": `${b.dy}px`, "--rot": `${b.r}deg`, width: b.w, height: b.h }}
                    />
                  ))}
                </>
              );
            })()}

            {/* Indicación */}
            {phase === "pack" && (
              packImg ? (
                <div className="pointer-events-none absolute left-2 rf-hint grid h-9 w-9 place-items-center rounded-full bg-orange-500 text-xl font-black text-white shadow-lg" style={{ top: LINE - 18 }}>→</div>
              ) : (
                <div className="pointer-events-none absolute left-4 top-[46px] rf-hint text-3xl drop-shadow-lg">👆</div>
              )
            )}
          </div>

          <p className={packImg ? "mt-10 text-2xl font-black text-fg" : "mt-8 text-sm font-semibold text-muted"}>
            {phase === "burst" ? "¡Abriendo!" : packImg ? "Deslizá para abrir" : "Deslizá el dedo por la línea de arriba para rasgarlo"}
          </p>
          {remaining > 0 && phase === "pack" && <p className={`mt-1 text-muted ${packImg ? "text-base" : "text-xs"}`}>Te quedan {remaining} sobres más</p>}
          {err && <p className="mt-2 text-sm text-red-500">{err}</p>}
        </div>
      )}

      {/* ---------- FIGURITAS: salen del sobre boca abajo y se dan vuelta tocándolas ---------- */}
      {(phase === "cards" || phase === "done") && result && (
        <div className="flex w-full flex-col items-center">
          <p className="mb-2 h-5 text-sm font-semibold text-muted">{allFlipped ? result.album.title : "Tocá cada figurita para darla vuelta"}</p>
          <div className="relative w-full" style={{ height: phase === "done" ? 250 : 470, transition: "height .6s ease" }}>
            {/* El sobre abierto, del que salen las figuritas */}
            <div
              className="rf-packout pointer-events-none absolute left-1/2 z-[2]"
              style={{ top: 205, width: PW * 0.72, height: (PH - LINE) * 0.72, marginLeft: -(PW * 0.72) / 2 }}
            >
              <div
                className="absolute inset-0 overflow-hidden shadow-[0_25px_40px_-12px_rgba(0,0,0,.6)]"
                style={packImg ? { ...img(LINE), backgroundSize: `${PW * 0.72}px ${PH * 0.72}px`, backgroundPosition: `0 ${-LINE * 0.72}px` } : { background: "linear-gradient(135deg,#ff6b00,#f03e3e,#7048e8)" }}
              >
                <div className="absolute inset-0" style={{ background: "radial-gradient(120% 85% at 50% 45%, transparent 55%, rgba(0,0,0,.35))" }} />
              </div>
              {/* boca del sobre: borde rasgado y adentro oscuro */}
              <div className="absolute inset-x-1 -top-[6px] h-4 rounded-[50%] bg-gradient-to-b from-black/80 to-black/30" />
              <div className="rf-torn absolute inset-x-0 -top-[2px] h-[6px]" />
            </div>
            {cards.map((s, i) => {
              const on = flipped.includes(i);
              const r = s.scratch ? { ring: "#c0c6cf", glow: "rgba(220,225,235,.9)", label: "Raspadita" } : RAR[s.rarity] || RAR.COMMON;
              const n = cards.length;
              const cw = n > 3 ? 82 : 104;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => (s.scratch && on ? setScratchOpen(true) : flip(i))}
                  className="rf-out absolute left-1/2 top-[24px] z-[1]"
                  style={{
                    perspective: 900,
                    width: cw,
                    marginLeft: -cw / 2,
                    "--x": `${(i - (n - 1) / 2) * (cw + 10)}px`,
                    animationDelay: `${700 + i * 450}ms`,
                    "--r0": `${(i - 1) * 4}deg`,
                  }}
                  aria-label={on ? s.title || `Figurita ${s.number}` : "Dar vuelta la figurita"}
                >
                  <div
                    className="relative aspect-[3/4] w-full"
                    style={{ transformStyle: "preserve-3d", transition: "transform .8s cubic-bezier(.3,1.3,.4,1)", transform: on ? "rotateY(0deg)" : "rotateY(180deg)", animation: on ? "rfLift .8s ease" : undefined }}
                  >
                    {/* Frente */}
                    <div
                      className={`absolute inset-0 overflow-hidden rounded-xl ${on && s.rarity !== "COMMON" ? "rf-pulse" : ""}`}
                      style={{ backfaceVisibility: "hidden", boxShadow: on ? `0 0 0 3px ${r.ring}, 0 0 34px 6px ${r.glow}` : "none" }}
                    >
                      {s.scratch ? (
                        <ScratchFace small />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.imageUrl} alt={s.title || ""} className="h-full w-full object-cover" draggable={false} />
                      )}
                      {s.rarity === "LEGENDARY" && <span className="rf-holo pointer-events-none absolute inset-0" />}
                      {s.rarity === "RARE" && <span className="rf-shine pointer-events-none absolute inset-0" />}
                    </div>
                    {/* Dorso */}
                    <div
                      className="rf-cardback absolute inset-0 overflow-hidden rounded-xl shadow-[0_10px_18px_-6px_rgba(0,0,0,.6)]"
                      style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
                    >
                      <div className="absolute inset-[5px] rounded-lg border-2 border-[#ffd43b]/70" />
                      <div className="absolute inset-0 grid place-items-center">
                        <div className="text-center">
                          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-orange-500 text-2xl font-black text-white shadow-lg ring-2 ring-white/80">?</div>
                          <div className="mt-2 text-[9px] font-black tracking-[.25em] text-[#ffd43b]">RIFTEA</div>
                        </div>
                      </div>
                      <div className="absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-black/25" />
                    </div>
                  </div>
                  {on && s.scratch && (
                    <div className="mt-2 text-center">
                      <div className="text-[12px] font-black text-fg">¡Raspadita!</div>
                      <span className="rf-pulse mt-1 inline-block rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-black text-white">TOCALA</span>
                    </div>
                  )}
                  {on && !s.scratch && (
                    <div className="mt-2 text-center">
                      <div className="truncate text-[12px] font-bold text-fg">{s.title}</div>
                      <div className="text-[11px] font-semibold" style={{ color: s.rarity === "COMMON" ? undefined : r.ring }}>
                        #{s.number} · {r.label}
                      </div>
                      {s.isNew && <span className="mt-1 inline-block rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-white">¡NUEVA!</span>}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {phase === "done" && (
            <div className="rf-fadein mt-8 space-y-3 text-center">
              {result.completed && <p className="text-2xl font-black text-amber-500">🏆 ¡Completaste el álbum!</p>}

              <p className="text-sm text-muted">
                {result.stickers.filter((s) => s.isNew).length} nuevas · llevás {result.progress.have} de {result.progress.total}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {remaining > 0 && (
                  <button onClick={() => onDone?.("again")} className="rounded-xl bg-orange-500 px-5 py-2.5 font-bold text-white">
                    Abrir otro ({remaining})
                  </button>
                )}
                <button onClick={() => onDone?.("album", result.album.id)} className="rounded-xl border border-line bg-card px-5 py-2.5 font-semibold">
                  Pegar en el álbum
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <style>{`
        .rf-float{animation:rfFloat 3.2s ease-in-out infinite}
        @keyframes rfFloat{0%,100%{translate:0 0}50%{translate:0 -10px}}
        .rf-shake{animation:rfShake .5s ease-in-out}
        @keyframes rfShake{0%,100%{translate:0 0}20%{translate:-6px 2px}40%{translate:6px -2px}60%{translate:-4px 1px}80%{translate:4px 0}}
        .rf-hint{animation:rfHint 1.8s ease-in-out infinite}
        @keyframes rfHint{0%{transform:translateX(0);opacity:0}15%{opacity:1}70%{transform:translateX(190px);opacity:1}100%{transform:translateX(210px);opacity:0}}
        .rf-pattern{background-image:radial-gradient(rgba(255,255,255,.35) 1.5px,transparent 1.6px);background-size:16px 16px}
        .rf-teeth{background:linear-gradient(135deg,transparent 50%,rgba(0,0,0,.18) 50%) 0 0/12px 12px,linear-gradient(225deg,transparent 50%,rgba(0,0,0,.18) 50%) 0 0/12px 12px}
        .rf-burst{background:radial-gradient(circle at 50% 18%,rgba(255,255,255,1) 0,rgba(255,236,153,.9) 12%,rgba(255,170,60,.45) 30%,transparent 60%);animation:rfBurst .9s ease-out forwards}
        @keyframes rfBurst{0%{opacity:0;transform:scale(.4)}30%{opacity:1}100%{opacity:0;transform:scale(1.6)}}
        .rf-conf{border-radius:2px;animation-name:rfConf;animation-timing-function:cubic-bezier(.3,.6,.6,1);animation-fill-mode:forwards}
        @keyframes rfConf{0%{transform:translate(0,0) rotate(0)}100%{transform:translate(var(--sway),110vh) rotate(var(--rot))}}
        .rf-scratch-tile{animation:rfTile .6s cubic-bezier(.2,1.4,.4,1) both}
        @keyframes rfTile{from{transform:scale(.4) rotate(-8deg);opacity:0}to{transform:none;opacity:1}}
        .rf-bit{border-radius:1px;animation:rfBit .75s cubic-bezier(.2,.7,.4,1) forwards}
        @keyframes rfBit{0%{transform:translate(0,0) rotate(0);opacity:1}40%{transform:translate(calc(var(--dx) * .5),var(--dy)) rotate(calc(var(--rot) * .5));opacity:1}100%{transform:translate(var(--dx),calc(var(--dy) + 90px)) rotate(var(--rot));opacity:0}}
        .rf-out{animation:rfOut 1.8s cubic-bezier(.55,.05,.25,1) both}
        @keyframes rfOut{0%{transform:translate(0,230px) rotate(var(--r0));opacity:0}6%{opacity:1}20%{transform:translate(0,190px) rotate(var(--r0))}42%{transform:translate(0,-14px) rotate(calc(var(--r0) * -1))}55%{transform:translate(0,-4px) rotate(var(--r0))}100%{transform:translate(var(--x),0) rotate(0)}}
        .rf-packout{animation:rfPackOut 3.8s ease both}
        @keyframes rfPackOut{0%{transform:translateY(-125px) scale(1.39)}17%{transform:none}20%{transform:translateY(7px) scaleY(.98)}24%{transform:none}32%{transform:translateY(7px) scaleY(.98)}36%{transform:none}44%{transform:translateY(7px) scaleY(.98)}48%{transform:none}56%{transform:translateY(7px) scaleY(.98)}60%{transform:none;opacity:1}76%{transform:none;opacity:1}100%{transform:translateY(180px) rotate(5deg);opacity:0}}
        .rf-glow{border-radius:50%;background:radial-gradient(closest-side,rgba(255,250,230,.95),rgba(255,230,160,.5) 50%,transparent);filter:blur(2px);animation:rfGlow .9s ease-out forwards}
        @keyframes rfGlow{0%{opacity:0;transform:scaleX(.3)}40%{opacity:1}100%{opacity:.7;transform:scaleX(1.05)}}
        .rf-squash{animation:rfSquash .55s cubic-bezier(.3,1.6,.5,1)}
        @keyframes rfSquash{0%{transform:scale(1)}30%{transform:scale(1.02,.97)}60%{transform:scale(.99,1.02)}100%{transform:scale(1)}}
        @keyframes rfStripFall{0%{transform:none;opacity:1}25%{transform:translate(calc(var(--d) * 50px),-70px) rotate(calc(var(--d) * 25deg))}100%{transform:translate(calc(var(--d) * 150px),460px) rotate(calc(var(--d) * 200deg));opacity:0}}
        @keyframes rfLift{0%{scale:1}45%{scale:1.15}100%{scale:1}}
        .rf-cardback{background:repeating-linear-gradient(45deg,rgba(255,255,255,.06) 0 6px,transparent 6px 14px),radial-gradient(circle at 50% 40%,#2f4fb0,#16275e 70%)}
        .rf-torn{background:linear-gradient(135deg,transparent 50%,#e9edf5 50%) 0 0/8px 8px,linear-gradient(225deg,transparent 50%,#e9edf5 50%) 0 0/8px 8px}
        .rf-rise{animation:rfRise .7s cubic-bezier(.2,1.3,.3,1) both}
        @keyframes rfRise{0%{opacity:0;transform:translateY(160px) scale(.6) rotate(-8deg)}100%{opacity:1;transform:none}}
        .rf-pulse{animation:rfPulse 1.6s ease-in-out infinite}
        @keyframes rfPulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.12)}}
        .rf-shine{background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.6) 45%,transparent 60%);background-size:250% 100%;animation:rfShine 2.2s linear infinite}
        @keyframes rfShine{0%{background-position:150% 0}100%{background-position:-100% 0}}
        .rf-holo{background:linear-gradient(120deg,rgba(255,0,128,.25),rgba(255,220,0,.25),rgba(0,255,180,.25),rgba(80,120,255,.3),rgba(255,0,128,.25));background-size:300% 300%;mix-blend-mode:color-dodge;animation:rfHolo 2.5s linear infinite}
        @keyframes rfHolo{0%{background-position:0% 50%}100%{background-position:100% 50%}}
        .rf-flash-gold{background:radial-gradient(circle,rgba(255,212,59,.65),rgba(255,140,0,.25) 45%,transparent 70%);animation:rfFlash 1.3s ease-out forwards}
        .rf-flash-blue{background:radial-gradient(circle,rgba(116,192,252,.5),transparent 65%);animation:rfFlash .9s ease-out forwards}
        @keyframes rfFlash{0%{opacity:0}15%{opacity:1}100%{opacity:0}}
        .rf-fadein{animation:rfFade .5s ease-out both}
        @keyframes rfFade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion: reduce){.rf-conf,.rf-bit,.rf-out,.rf-packout,.rf-float,.rf-hint,.rf-holo,.rf-shine,.rf-pulse{animation:none}.rf-out{transform:translateX(var(--x))}.rf-packout{display:none}}
      `}</style>
    </div>
  );
}

"use client";
// Abrir un sobre a mano: el sobre se inclina con el dedo/mouse, se rasga deslizando por la línea de arriba,
// sale una luz y las figuritas quedan boca abajo. Se dan vuelta tocándolas, una por una; las raras brillan
// en celeste y las legendarias explotan en dorado.
import { useCallback, useEffect, useRef, useState } from "react";

const RAR = {
  COMMON: { label: "Común", glow: "rgba(255,255,255,.55)", ring: "#ffffff" },
  RARE: { label: "Rara", glow: "rgba(116,192,252,.9)", ring: "#74c0fc" },
  LEGENDARY: { label: "Legendaria", glow: "rgba(255,212,59,1)", ring: "#ffd43b" },
};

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
      if (p > drag.current.max + 0.06) {
        drag.current.max = p;
        buzz(8);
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
    setTimeout(() => setPhase("cards"), 900);
  }, [onOpen]);

  // Si se va el puntero de la ventana, soltamos
  useEffect(() => {
    const up = () => onUp();
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  });

  const flip = (i) => {
    if (flipped.includes(i) || !result) return;
    const s = result.stickers[i];
    setFlipped((f) => [...f, i]);
    if (s.rarity === "LEGENDARY") {
      setFlash("gold");
      buzz([60, 40, 120, 40, 200]);
      setTimeout(() => setFlash(null), 1300);
    } else if (s.rarity === "RARE") {
      setFlash("blue");
      buzz([40, 30, 80]);
      setTimeout(() => setFlash(null), 900);
    } else buzz(25);
  };

  const allFlipped = result && flipped.length >= result.stickers.length;
  useEffect(() => {
    if (allFlipped) setTimeout(() => setPhase("done"), 700);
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
            className={`relative ${phase === "burst" ? "rf-shake" : "rf-float"}`}
            style={{ width: PW, height: PH, ...tiltStyle, transformStyle: "preserve-3d", transition: drag.current ? "none" : "transform .25s ease-out" }}
          >
            {/* luz que sale de adentro */}
            {phase === "burst" && <div className="rf-burst pointer-events-none absolute -inset-24 z-0" />}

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

            {/* Tira de arriba (la que se arranca) */}
            <div
              className="absolute inset-x-0 top-0 origin-bottom"
              style={{
                height: packImg ? LINE : 70,
                transform:
                  phase === "burst"
                    ? `translate(${tearDir * 160}px,-260px) rotate(${tearDir * 38}deg)`
                    : `translateY(${-tear * 10}px) rotate(${tearDir * tear * 4}deg)`,
                transition: phase === "burst" ? "transform .7s cubic-bezier(.2,.8,.2,1), opacity .7s" : "none",
                opacity: phase === "burst" ? 0 : 1,
                transformOrigin: tearDir > 0 ? "100% 100%" : "0% 100%",
              }}
            >
              {packImg ? (
                <div className="absolute inset-0 overflow-hidden" style={img(0)}>
                  <div className="absolute inset-0 mix-blend-overlay" style={shineStyle} />
                </div>
              ) : (
              <div className={`absolute inset-0 overflow-hidden rounded-t-[22px] ${art ? "bg-gradient-to-r from-[#16275e] via-[#233f8f] to-[#16275e]" : "bg-gradient-to-r from-[#ff922b] via-[#ff6b6b] to-[#9775fa]"}`}>
                {art && <div className="absolute inset-x-0 top-[24px] text-center text-[11px] font-black tracking-[.25em] text-[#ffd43b]">SOBRE · 3 FIGURITAS</div>}
                <div className="absolute inset-0 mix-blend-overlay" style={shineStyle} />
                <div className="absolute inset-x-0 top-0 h-3 rf-teeth rotate-180" />
              </div>
              )}
            </div>

            {/* Línea para rasgar */}
            <div className="absolute inset-x-3 h-0 border-t-[3px] border-dashed border-white/80" style={{ top: LINE }} />
            <div
              className="absolute h-[10px] rounded-full bg-white shadow-[0_0_18px_6px_rgba(255,255,255,.9)]"
              style={{
                top: LINE - 4,
                width: `${tear * 100}%`,
                left: tearDir > 0 ? 0 : "auto",
                right: tearDir < 0 ? 0 : "auto",
                opacity: tear > 0 ? 1 : 0,
              }}
            />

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
            {result.stickers.map((s, i) => {
              const on = flipped.includes(i);
              const r = RAR[s.rarity] || RAR.COMMON;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => flip(i)}
                  className="rf-out absolute left-1/2 top-[24px] z-[1] w-[104px]"
                  style={{
                    perspective: 900,
                    marginLeft: -52,
                    animationDelay: `${i * 220}ms`,
                    "--x": `${(i - (result.stickers.length - 1) / 2) * 116}px`,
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
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.imageUrl} alt={s.title || ""} className="h-full w-full object-cover" draggable={false} />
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
                  {on && (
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
        .rf-out{animation:rfOut 1.5s cubic-bezier(.45,.05,.3,1) both}
        @keyframes rfOut{0%{transform:translate(0,230px) rotate(var(--r0));opacity:0}8%{opacity:1}45%{transform:translate(0,-6px) rotate(var(--r0))}60%{transform:translate(0,-6px) rotate(var(--r0))}100%{transform:translate(var(--x),0) rotate(0)}}
        .rf-packout{animation:rfPackOut 2.4s ease both}
        @keyframes rfPackOut{0%{transform:translateY(40px) scale(.95);opacity:0}12%{transform:none;opacity:1}62%{transform:none;opacity:1}100%{transform:translateY(160px) rotate(6deg);opacity:0}}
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
        @media (prefers-reduced-motion: reduce){.rf-out,.rf-packout,.rf-float,.rf-hint,.rf-holo,.rf-shine,.rf-pulse{animation:none}.rf-out{transform:translateX(var(--x))}.rf-packout{display:none}}
      `}</style>
    </div>
  );
}

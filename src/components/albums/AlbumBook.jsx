"use client";
// Álbum tipo libro: hojas con espacios numerados para pegar las figuritas y efecto de pasar página.
// En el celu se ve una hoja por vez; en pantallas grandes, el álbum abierto (dos hojas).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { albumArt } from "@/lib/seed-albums";

const PER_PAGE = 6;


const tilt = (n) => ((n * 37) % 7) / 2 - 1.5; // inclinación fija por figurita, como pegada a mano

function Slot({ s, preview, fresh, onPaste, onZoom }) {
  const showImg = (s.pasted || preview) && s.imageUrl;
  const ready = s.count > 0 && !s.pasted;
  const rare = s.rarity === "RARE" ? "Rara" : s.rarity === "LEGENDARY" ? "Legendaria" : "";
  return (
    <button
      type="button"
      data-slot={s.id}
      onClick={s.pasted ? () => onZoom(s) : ready ? () => onPaste(s) : undefined}
      className={`relative mx-auto block aspect-[3/4] h-full max-w-full rounded-lg ${ready ? "rf-ready" : ""}`}
      style={{ containerType: "inline-size" }}
      aria-label={s.pasted ? `Figurita ${s.number}` : ready ? `Pegar la ${s.number}` : `Espacio ${s.number}`}
    >
      <span
        className={`absolute inset-0 flex flex-col items-center justify-center rounded-lg border-2 border-dashed ${
          ready ? "border-orange-400 bg-orange-50" : "border-[#d9cdb6] bg-[#f3ecdd]"
        }`}
      >
        <span className={`font-black leading-none ${ready ? "text-orange-500" : "text-[#cbbd9f]"}`} style={{ fontSize: "min(30px, 32cqw)" }}>{s.number}</span>
        {rare && !ready && <span className="font-bold uppercase tracking-wide text-[#bfae8a]" style={{ fontSize: "min(9px, 10cqw)" }}>{rare}</span>}
        {ready && <span className="mt-0.5 font-black uppercase text-orange-500" style={{ fontSize: "min(10px, 11cqw)" }}>Pegala</span>}
      </span>
      {showImg && (
        <span
          className={`absolute inset-0 overflow-hidden rounded-md bg-white p-[3px] shadow-[0_2px_6px_rgba(0,0,0,.25)] ${fresh ? "rf-stick" : ""} ${!s.pasted ? "opacity-40" : ""}`}
          style={{
            transform: s.place
              ? `translate(${(s.place.x || 0) * 100}%, ${(s.place.y || 0) * 100}%) rotate(${s.place.r || 0}deg)`
              : `rotate(${tilt(s.number)}deg)`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.thumbUrl || s.imageUrl} alt={s.title || ""} className="h-full w-full rounded-[4px] object-cover" draggable={false} />
          {s.rarity === "LEGENDARY" && s.pasted && <span className="rf-holo pointer-events-none absolute inset-0" />}
          {fresh && <span className="rf-spark pointer-events-none absolute inset-0" />}
        </span>
      )}
    </button>
  );
}

function Paper({ page, side, children }) {
  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-[#fbf6ea] ${side === "L" ? "rounded-l-xl" : "rounded-r-xl"}`}
      style={{
        backgroundImage:
          side === "L"
            ? "linear-gradient(to left, rgba(0,0,0,.12), transparent 9%)"
            : "linear-gradient(to right, rgba(0,0,0,.12), transparent 9%)",
      }}
    >
      {children}
      {page != null && <div className="absolute bottom-2 w-full text-center text-[11px] font-semibold text-[#b3a382]">{page}</div>}
    </div>
  );
}

// La tapa girando sobre el lomo en dos partes: la de afuera se dobla un poco (cartón fino, no tabla)
function CoverFlex({ p, w, h, left, front, dragging, onMove, onUp }) {
  const A = 0.74; // parte que gira entera
  const flex = Math.sin(Math.PI * p) * (dragging ? 26 : 16); // cuánto se curva el borde
  const shade = Math.min(0.55, p * 0.7);
  const face = (offset, width) => (
    <div className="absolute inset-0 overflow-hidden" style={{ backfaceVisibility: "hidden" }}>
      <div className="absolute top-0" style={{ left: -offset, width: w, height: h }}>
        {front}
      </div>
      <div className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(to left, rgba(255,255,255,${0.18 * Math.sin(Math.PI * p)}), rgba(0,0,0,${shade}))` }} />
      {width < w && <div className="pointer-events-none absolute inset-y-0 left-0 w-3" style={{ background: `linear-gradient(to right, rgba(0,0,0,${0.25 * Math.sin(Math.PI * p)}), transparent)` }} />}
    </div>
  );
  const back = <div className="absolute inset-0 bg-white" style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)", boxShadow: `inset -12px 0 18px -10px rgba(0,0,0,${0.3 * (1 - p)})` }} />;
  return (
    <>
      {/* sombra de la tapa sobre la hoja de abajo */}
      <div
        className="pointer-events-none absolute top-0 z-20"
        style={{ left, width: w, height: h, background: `linear-gradient(to right, rgba(0,0,0,${0.5 * (1 - p) * Math.min(1, p * 4)}), rgba(0,0,0,0) ${25 + p * 70}%)` }}
      />
      <div
        className="absolute top-0 z-30"
        style={{ left, width: w * A, height: h, transformStyle: "preserve-3d", transformOrigin: "0% 50%", transform: `rotateY(${-180 * p}deg)` }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {face(0, w * A)}
        {back}
        <div className="absolute top-0" style={{ left: "100%", width: w * (1 - A), height: h, transformStyle: "preserve-3d", transformOrigin: "0% 50%", transform: `rotateY(${-flex}deg)` }}>
          {face(w * A, w * (1 - A))}
          {back}
        </div>
      </div>
    </>
  );
}

// Hojas con la misma física del lector de PDF (page-flip): se agarran de la esquina, se doblan y
// siguen al dedo; soltás y terminan de pasar o vuelven.
export default function AlbumBook({ album, have, total, preview, onPaste, onZoom, freshIds, goToRef, maxH = 0, compact = false, forceTwo, locked = false }) {
  const stickers = album.stickers;
  // Todas las hojas son blandas (la tapa también se dobla). Abierto (dos hojas): una hoja invisible a la
  // izquierda de la tapa para que el álbum arranque cerrado, y el dorso blanco de la tapa y la contratapa.
  const pagesFor = useCallback(
    (two) => {
      const out = two ? [{ kind: "none" }, { kind: "cover" }, { kind: "white" }] : [{ kind: "cover" }];
      for (let i = 0, n = 1; i < stickers.length; i += PER_PAGE, n++) out.push({ kind: "slots", items: stickers.slice(i, i + PER_PAGE), n });
      if (two) out.push({ kind: "white" });
      out.push({ kind: "back" });
      if (two && out.length % 2) out.push({ kind: "none" });
      return out;
    },
    // solo cambia la estructura si cambian las figuritas del álbum (no cuando pegás una)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stickers.map((x) => x.id).join(",")]
  );
  const byId = Object.fromEntries(stickers.map((x) => [x.id, x]));
  const [pages, setPages] = useState(() => pagesFor(false));

  const stageRef = useRef(null);
  const hostRef = useRef(null);
  const flipRef = useRef(null);
  const curRef = useRef(0);
  const [nodes, setNodes] = useState([]);
  const [current, setCurrent] = useState(0);
  const [twoPages, setTwoPages] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const count = pages.length;

  const build = useCallback(async () => {
    const stage = stageRef.current;
    const host = hostRef.current;
    if (!stage || !host) return;
    const W = Math.min(stage.clientWidth, 1000);
    const limH = maxH > 0 ? maxH / 1.35 : Infinity; // que entre en el alto disponible (celu acostado)
    const pw1 = Math.min(W, 560, limH);
    const pw2 = Math.min(W / 2, 560, limH);
    const two = typeof forceTwo === "boolean" ? forceTwo : W >= 760;
    const pw = Math.floor(two ? pw2 : pw1);
    const ph = Math.floor(pw * 1.35);
    const keep = curRef.current || 0;
    const pages = pagesFor(two);
    try {
      flipRef.current?.destroy();
    } catch {}
    flipRef.current = null;
    host.replaceChildren();
    const book = document.createElement("div");
    host.appendChild(book);
    const els = pages.map((p) => {
      const el = document.createElement("div");
      el.className = p.kind === "none" ? "rf-albpage rf-none" : "rf-albpage";
      book.appendChild(el);
      return el;
    });
    setPages(pages);
    setNodes(els);
    setTwoPages(two);
    setSize({ w: pw, h: ph });
    const { PageFlip } = await import("page-flip");
    const flip = new PageFlip(book, {
      width: pw,
      height: ph,
      size: "fixed",
      showCover: false,
      usePortrait: !two,
      autoSize: false,
      drawShadow: true,
      maxShadowOpacity: 0.45,
      flippingTime: 650,
      mobileScrollSupport: false,
      showPageCorners: true,
      disableFlipByClick: true,
      clickEventForward: true,
      swipeDistance: 10,
    });
    flip.loadFromHTML(els);
    flip.on("flip", (e) => {
      setCurrent(e.data);
      curRef.current = e.data;
      if (navigator.vibrate) navigator.vibrate(8);
    });
    if (keep) flip.turnToPage(Math.min(keep, pages.length - 1));
    flipRef.current = flip;
    setCurrent(flip.getCurrentPageIndex());
  }, [pagesFor, maxH, forceTwo]);

  useEffect(() => {
    build();
    let t;
    let lastW = stageRef.current?.clientWidth;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (stageRef.current?.clientWidth !== lastW) {
          lastW = stageRef.current?.clientWidth;
          build();
        }
      }, 250);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
      try {
        flipRef.current?.destroy();
      } catch {}
      flipRef.current = null;
    };
  }, [build]);

  // Para que el álbum vaya solo a la hoja de una figurita antes de pegarla
  useEffect(() => {
    if (!goToRef) return;
    goToRef.current = (stickerId) =>
      new Promise((resolve) => {
        const f = flipRef.current;
        const idx = stickers.findIndex((x) => x.id === stickerId);
        if (!f || idx < 0) return resolve();
        const pageIdx = pages.findIndex((pg) => pg.kind === "slots" && pg.items.some((x) => x.id === stickerId));
        const cur = f.getCurrentPageIndex();
        const left = cur - (cur % 2);
        const visible = !twoPages ? [cur] : [left, left + 1];
        if (visible.includes(pageIdx)) return resolve();
        f.flip(pageIdx);
        setTimeout(resolve, 900);
      });
  });

  // ---- Tapa semirrígida: se dobla un poco menos que una hoja (cartón fino). Se agarra y sigue al dedo;
  // cuando el dedo pasa la mitad de la tapa, termina de abrirse sola. ----
  const [cv, setCv] = useState(null); // { p: 0 cerrada → 1 abierta, flex: cuánto se dobla }
  const cvDrag = useRef(null);
  const [grab, setGrab] = useState(false);
  const firstIdx = twoPages ? 2 : 1;
  const innerWhite = () => (twoPages ? nodes[2] : null);
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const animCover = (from, to, done) => {
    const t0 = performance.now();
    const dur = 750 * Math.abs(to - from) + 200;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      setCv({ p: from + (to - from) * ease(k) });
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  };
  const prepOpen = () => {
    flipRef.current?.turnToPage(firstIdx);
    innerWhite()?.classList.add("rf-hide");
  };
  const openCover = (from = 0) => {
    if (from === 0) prepOpen();
    setCurrent(firstIdx);
    curRef.current = firstIdx;
    try {
      navigator.vibrate?.(10);
    } catch {}
    animCover(from, 1, () => {
      innerWhite()?.classList.remove("rf-hide");
      setCv(null);
    });
  };
  const closeCover = (from = 1) => {
    innerWhite()?.classList.add("rf-hide");
    setCv({ p: from });
    animCover(from, 0, () => {
      flipRef.current?.turnToPage(0);
      setCurrent(0);
      curRef.current = 0;
      innerWhite()?.classList.remove("rf-hide");
      setCv(null);
    });
  };
  const onCvDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    cvDrag.current = { x0: e.clientX, spine: r.left, w: r.width, started: false, p: 0 };
    setGrab(true);
  };
  const onCvMove = (e) => {
    const d = cvDrag.current;
    if (!d) return;
    if (!d.started) {
      if (Math.abs(e.clientX - d.x0) < 6) return;
      d.started = true;
      prepOpen();
    }
    // El borde de la tapa sigue al dedo; pasada la mitad, se abre sola
    const frac = (e.clientX - d.spine) / d.w;
    const p = Math.acos(Math.max(-1, Math.min(1, frac))) / Math.PI;
    d.p = p;
    if (frac < 0.5) {
      cvDrag.current = null;
      setGrab(false);
      return openCover(p);
    }
    setCv({ p, dragging: true });
  };
  const onCvUp = () => {
    const d = cvDrag.current;
    cvDrag.current = null;
    setGrab(false);
    if (!d) return;
    if (!d.started) return openCover(0); // un toque abre la tapa
    animCover(d.p, 0, () => {
      flipRef.current?.turnToPage(0);
      innerWhite()?.classList.remove("rf-hide");
      setCv(null);
    });
  };

  const go = (d) => {
    const f = flipRef.current;
    if (!f || cv) return;
    const cur = f.getCurrentPageIndex();
    if (d > 0 && cur - (twoPages ? cur % 2 : 0) === 0) return openCover(0);
    if (d < 0 && cur - (twoPages ? cur % 2 : 0) === firstIdx) return closeCover(1);
    if (d > 0) f.flipNext();
    else f.flipPrev();
  };

  const renderPage = (p, side) => {
    if (!p || p.kind === "none") return <div className="h-full w-full" />;
    if (p.kind === "cover" && albumArt(album.title))
      return (
        <div className="relative h-full w-full cursor-pointer overflow-hidden rounded-r-xl bg-zinc-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={albumArt(album.title)} alt={album.title} className="h-full w-full object-cover" draggable={false} />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-black/35 to-transparent" />
          <div className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-black text-white backdrop-blur-sm">{have}/{total}</div>
          <div className="rf-tapa-hint pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">Tocá para abrir ›</div>
        </div>
      );
    if (p.kind === "cover")
      return (
        <div className="relative flex h-full w-full flex-col items-center justify-between overflow-hidden rounded-r-xl bg-gradient-to-br from-orange-500 via-rose-500 to-violet-600 p-6 text-white shadow-inner">
          <div className="pointer-events-none absolute inset-0 opacity-25" style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)", backgroundSize: "14px 14px" }} />
          <div className="relative text-center">
            <div className="text-[11px] font-black tracking-[.35em] opacity-90">ÁLBUM OFICIAL</div>
            <div className="mt-1 text-4xl font-black leading-none drop-shadow">{album.title}</div>
            <div className="mt-1 text-sm opacity-90">de {album.artist}</div>
          </div>
          {album.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={album.coverUrl} alt="" className="relative w-[46%] rotate-[-4deg] rounded-lg border-4 border-white shadow-2xl" draggable={false} />
          )}
          <div className="relative text-center">
            <div className="text-2xl font-black">{have}/{total}</div>
            <div className="text-xs opacity-90">{have === total && total ? "🏆 ¡Completo!" : "Deslizá para abrirlo ›"}</div>
          </div>
        </div>
      );
    if (p.kind === "white") return <div className="h-full w-full bg-white" />;
    if (p.kind === "back")
      return (
        <div className="flex h-full w-full flex-col items-center justify-end bg-white pb-6">
          <div className="text-sm font-black tracking-wide text-orange-500">Riftea</div>
          <div className="text-[10px] text-zinc-400">riftea.com</div>
        </div>
      );
    return (
      <Paper side={side} page={p.n}>
        <div className="grid h-full min-h-0 grid-cols-2 grid-rows-3 gap-x-3 gap-y-3 px-5 pb-7 pt-5">
          {p.items.map((it) => byId[it.id] || it).map((s) => (
            <div key={s.id} className="min-h-0">
            <Slot key={s.id} s={s} preview={preview} fresh={freshIds.has(s.id)} onPaste={onPaste} onZoom={onZoom} />
            </div>
          ))}
        </div>
      </Paper>
    );
  };


  const shown = twoPages ? [pages[current - (current % 2)], pages[current - (current % 2) + 1]] : [pages[current]];
  const nums = shown.filter((pg) => pg?.kind === "slots").map((pg) => pg.n);
  const atStart = shown.some((pg) => pg?.kind === "cover") && !shown.some((pg) => pg?.kind === "white");
  const label = atStart ? "Tapa" : nums.length ? (nums.length > 1 ? `Hojas ${nums[0]}–${nums[1]}` : `Hoja ${nums[0]}`) : "Contratapa";
  const atEnd = shown.some((pg) => pg?.kind === "back");

  return (
    <div className="select-none">
      <div ref={stageRef} className="flex w-full justify-center" style={{ minHeight: size.h || (maxH ? Math.min(400, maxH) : 400) }}>
        <div className="relative" style={{ width: twoPages ? size.w * 2 : size.w, height: size.h, perspective: 2200 }}>
          <div ref={hostRef} className="rf-albhost" style={{ width: twoPages ? size.w * 2 : size.w, height: size.h }} />
          {/* Tapa cerrada: la agarrás de cualquier lado */}
          {((atStart && !cv) || grab) && size.w > 0 && (
            <div
              className="absolute top-0 z-20 cursor-grab touch-none"
              style={{ left: twoPages ? size.w : 0, width: size.w, height: size.h }}
              onPointerDown={onCvDown}
              onPointerMove={onCvMove}
              onPointerUp={onCvUp}
              onPointerCancel={onCvUp}
            />
          )}
          {cv && <CoverFlex p={cv.p} w={size.w} h={size.h} left={twoPages ? size.w : 0} front={renderPage(pages[twoPages ? 1 : 0], "R")} dragging={cv.dragging} onMove={onCvMove} onUp={onCvUp} />}
          {/* Mientras pegás una figurita, las hojas no se pasan (ni con el segundo dedo) */}
          {locked && <div className="absolute inset-0 z-30" style={{ touchAction: "none" }} />}
        </div>
      </div>
      {nodes.length === pages.length &&
        pages.map((p, i) => createPortal(<div className="h-full w-full">{renderPage(p, twoPages ? (i % 2 ? "L" : "R") : "R")}</div>, nodes[i], `pg${i}`))}

      <div className={`${compact ? "hidden" : "mt-4 flex"} items-center justify-center gap-4`}>
        <button onClick={() => go(-1)} disabled={atStart || current === 0} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-card text-xl font-bold disabled:opacity-30" aria-label="Hoja anterior">‹</button>
        <span className="min-w-24 text-center text-sm font-semibold text-muted">{label}</span>
        <button onClick={() => go(1)} disabled={atEnd} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-card text-xl font-bold disabled:opacity-30" aria-label="Hoja siguiente">›</button>
      </div>
      {!compact && <p className="mt-1 text-center text-[11px] text-muted">Agarrá la hoja de la esquina y arrastrala</p>}

      <style>{`
.rf-albpage{background:#fbf6ea;overflow:hidden}
.rf-albhost .stf__parent{margin:0 auto}
.rf-albpage.rf-none{background:transparent !important}
.rf-hide{visibility:hidden !important}
.rf-tapa-hint{animation:rfTapa 1.6s ease-in-out infinite}
@keyframes rfTapa{0%,100%{transform:translateX(0)}50%{transform:translateX(-4px)}}
.rf-ready{animation:rfReady 1.4s ease-in-out infinite}
@keyframes rfReady{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}
.rf-stick{animation:rfStick .35s ease-out both}
@keyframes rfStick{0%{scale:1.06;box-shadow:0 14px 22px rgba(0,0,0,.35)}55%{scale:.98}100%{scale:1}}
.rf-spark{background:radial-gradient(circle,rgba(255,255,255,.95),rgba(255,255,255,0) 60%);animation:rfSpark .7s .35s ease-out both}
@keyframes rfSpark{0%{opacity:0;transform:scale(.4)}40%{opacity:1}100%{opacity:0;transform:scale(1.6)}}
.rf-holo{background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.6) 45%,rgba(255,200,80,.25) 52%,transparent 62%);background-size:250% 100%;mix-blend-mode:screen;animation:rfHolo 2.6s linear infinite}
@keyframes rfHolo{0%{background-position:150% 0}100%{background-position:-100% 0}}
@media (prefers-reduced-motion: reduce){.rf-ready,.rf-stick,.rf-spark,.rf-holo{animation:none}}
`}</style>
    </div>
  );
}

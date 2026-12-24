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
      onClick={s.pasted ? () => onZoom(s) : ready ? () => onPaste(s) : undefined}
      className={`relative mx-auto block aspect-[3/4] h-full max-w-full rounded-lg ${ready ? "rf-ready" : ""}`}
      aria-label={s.pasted ? `Figurita ${s.number}` : ready ? `Pegar la ${s.number}` : `Espacio ${s.number}`}
    >
      <span
        className={`absolute inset-0 flex flex-col items-center justify-center rounded-lg border-2 border-dashed ${
          ready ? "border-orange-400 bg-orange-50" : "border-[#d9cdb6] bg-[#f3ecdd]"
        }`}
      >
        <span className={`text-3xl font-black ${ready ? "text-orange-500" : "text-[#cbbd9f]"}`}>{s.number}</span>
        {rare && !ready && <span className="text-[9px] font-bold uppercase tracking-wide text-[#bfae8a]">{rare}</span>}
        {ready && <span className="mt-0.5 text-[10px] font-black uppercase text-orange-500">Pegala</span>}
      </span>
      {showImg && (
        <span
          className={`absolute inset-0 overflow-hidden rounded-md bg-white p-[3px] shadow-[0_2px_6px_rgba(0,0,0,.25)] ${fresh ? "rf-stick" : ""} ${!s.pasted ? "opacity-40" : ""}`}
          style={{ transform: `rotate(${tilt(s.number)}deg)` }}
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

// Hojas con la misma física del lector de PDF (page-flip): se agarran de la esquina, se doblan y
// siguen al dedo; soltás y terminan de pasar o vuelven.
export default function AlbumBook({ album, have, total, preview, onPaste, onZoom, freshIds, goToRef }) {
  const stickers = album.stickers;
  // Abierto (dos hojas) lleva el dorso blanco de la tapa y de la contratapa, como el de papel
  const pagesFor = useCallback(
    (two) => {
      const out = [{ kind: "cover" }];
      if (two) out.push({ kind: "white" });
      for (let i = 0, n = 1; i < stickers.length; i += PER_PAGE, n++) out.push({ kind: "slots", items: stickers.slice(i, i + PER_PAGE), n });
      if (two) out.push({ kind: "white" });
      out.push({ kind: "back" });
      return out;
    },
    [stickers]
  );
  const [pages, setPages] = useState(() => pagesFor(false));

  const stageRef = useRef(null);
  const hostRef = useRef(null);
  const flipRef = useRef(null);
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
    const two = W >= 760;
    let pw = two ? Math.min(W / 2, 470) : Math.min(W, 440);
    pw = Math.floor(pw);
    const ph = Math.floor(pw * 1.35);
    const keep = flipRef.current?.getCurrentPageIndex?.() || 0;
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
      el.className = "rf-albpage";
      if (p.kind !== "slots") el.dataset.density = "hard";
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
      showCover: true,
      usePortrait: !two,
      autoSize: false,
      drawShadow: true,
      maxShadowOpacity: 0.5,
      flippingTime: 800,
      mobileScrollSupport: false,
      showPageCorners: true,
      disableFlipByClick: true,
      clickEventForward: true,
      swipeDistance: 20,
    });
    flip.loadFromHTML(els);
    flip.on("flip", (e) => {
      setCurrent(e.data);
      if (navigator.vibrate) navigator.vibrate(8);
    });
    if (keep) flip.turnToPage(Math.min(keep, pages.length - 1));
    flipRef.current = flip;
    setCurrent(flip.getCurrentPageIndex());
  }, [pagesFor]);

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
        const left = cur % 2 ? cur : cur - 1;
        const visible = !twoPages ? [cur] : cur === 0 ? [0] : [left, left + 1];
        if (visible.includes(pageIdx)) return resolve();
        f.flip(pageIdx);
        setTimeout(resolve, 900);
      });
  });

  // ---- Tapa en 3D: gira sobre el lomo con perspectiva, grosor, luz y sombra sobre la hoja de abajo ----
  // cover = { p: 0..1 (0 cerrada, 1 abierta), anim: bool }
  const [cover, setCover] = useState(null);
  const coverDrag = useRef(null);
  const innerNode = () => (twoPages ? nodes[1] : null); // dorso blanco de la tapa (abierto)

  const animateCover = (from, to, done) => {
    const t0 = performance.now();
    const dur = 900 * Math.abs(to - from) + 250;
    const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      setCover({ p: from + (to - from) * ease(k) });
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  };

  const openCover = (from = 0) => {
    const f = flipRef.current;
    if (!f) return;
    f.turnToPage(1);
    const inner = innerNode();
    if (inner) inner.classList.add("rf-hide");
    setCurrent(1);
    try {
      navigator.vibrate?.(12);
    } catch {}
    animateCover(from, 1, () => {
      if (inner) inner.classList.remove("rf-hide");
      setCover(null);
    });
  };
  const closeCover = (from = 1) => {
    const f = flipRef.current;
    if (!f) return;
    const inner = innerNode();
    if (inner) inner.classList.add("rf-hide");
    animateCover(from, 0, () => {
      f.turnToPage(0);
      setCurrent(0);
      if (inner) inner.classList.remove("rf-hide");
      setCover(null);
    });
    setCover({ p: from });
  };

  const go = (d) => {
    const f = flipRef.current;
    if (!f || cover) return;
    const cur = f.getCurrentPageIndex();
    if (d > 0 && cur === 0) return openCover();
    if (d < 0 && (cur === 1 || (twoPages && cur === 2))) return closeCover();
    if (d > 0) f.flipNext();
    else f.flipPrev();
  };

  // Abrir la tapa arrastrándola con el dedo
  const onCoverDown = (e) => {
    coverDrag.current = { x: e.clientX, p: 0 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const f = flipRef.current;
    f?.turnToPage(1);
    const inner = innerNode();
    if (inner) inner.classList.add("rf-hide");
    setCover({ p: 0 });
  };
  const onCoverMove = (e) => {
    if (!coverDrag.current) return;
    const dx = coverDrag.current.x - e.clientX;
    const p = Math.max(0, Math.min(1, dx / (size.w * (twoPages ? 1.6 : 1.1))));
    coverDrag.current.p = p;
    setCover({ p });
  };
  const onCoverUp = () => {
    const d = coverDrag.current;
    if (!d) return;
    coverDrag.current = null;
    if (d.p > 0.25) openCover(d.p);
    else
      animateCover(d.p, 0, () => {
        flipRef.current?.turnToPage(0);
        const inner = innerNode();
        if (inner) inner.classList.remove("rf-hide");
        setCover(null);
        setCurrent(0);
      });
  };

  const renderPage = (p, side) => {
    if (!p) return <div className="h-full w-full" />;
    if (p.kind === "cover" && albumArt(album.title))
      return (
        <div className="relative h-full w-full overflow-hidden rounded-r-xl bg-zinc-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={albumArt(album.title)} alt={album.title} className="h-full w-full object-cover" draggable={false} />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-black/35 to-transparent" />
          <div className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-black text-white backdrop-blur-sm">{have}/{total}</div>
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
          {p.items.map((s) => (
            <div key={s.id} className="min-h-0">
            <Slot key={s.id} s={s} preview={preview} fresh={freshIds.has(s.id)} onPaste={onPaste} onZoom={onZoom} />
            </div>
          ))}
        </div>
      </Paper>
    );
  };


  const shown = twoPages && current > 0 ? [current % 2 ? current : current - 1].flatMap((l) => [pages[l], pages[l + 1]]) : [pages[current]];
  const nums = shown.filter((pg) => pg?.kind === "slots").map((pg) => pg.n);
  const label =
    current === 0 ? "Tapa" : nums.length ? (nums.length > 1 ? `Hojas ${nums[0]}–${nums[1]}` : `Hoja ${nums[0]}`) : "Contratapa";
  const atEnd = shown.includes(pages[count - 1]);

  return (
    <div className="select-none">
      <div ref={stageRef} className="flex w-full justify-center" style={{ minHeight: size.h || 400 }}>
        <div className="relative" style={{ width: twoPages ? size.w * 2 : size.w, height: size.h, perspective: 2200 }}>
          <div ref={hostRef} className="rf-albhost" style={{ width: twoPages ? size.w * 2 : size.w, height: size.h }} />
          {/* Tapa cerrada: se agarra y se abre en 3D */}
          {current === 0 && !cover && size.w > 0 && (
            <div
              className="absolute top-0 z-10 cursor-grab touch-none"
              style={{ left: twoPages ? size.w : 0, width: size.w, height: size.h }}
              onPointerDown={onCoverDown}
              onPointerMove={onCoverMove}
              onPointerUp={onCoverUp}
              onPointerCancel={onCoverUp}
            />
          )}
          {cover && (
            <>
              {/* sombra de la tapa sobre la hoja de abajo */}
              <div
                className="pointer-events-none absolute top-0 z-10"
                style={{
                  left: twoPages ? size.w : 0,
                  width: size.w,
                  height: size.h,
                  background: `linear-gradient(to right, rgba(0,0,0,${0.55 * (1 - cover.p) * Math.min(1, cover.p * 4)}), rgba(0,0,0,0) ${30 + cover.p * 70}%)`,
                }}
              />
              <div
                className="absolute top-0 z-20"
                style={{ left: twoPages ? size.w : 0, width: size.w, height: size.h, transformStyle: "preserve-3d", transformOrigin: "0% 50%", transform: `rotateY(${-180 * cover.p}deg)` }}
                onPointerMove={onCoverMove}
                onPointerUp={onCoverUp}
                onPointerCancel={onCoverUp}
              >
                {/* frente (la ilustración) */}
                <div className="absolute inset-0 overflow-hidden rounded-r-xl" style={{ backfaceVisibility: "hidden", transform: "translateZ(3px)" }}>
                  {renderPage(pages[0], "R")}
                  <div className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(to left, rgba(255,255,255,${0.25 * Math.sin(Math.PI * cover.p)}), rgba(0,0,0,${0.5 * cover.p}))` }} />
                </div>
                {/* canto de la tapa (cartón) */}
                <div className="absolute right-0 top-0 h-full bg-[#d9d2c3]" style={{ width: 6, transform: "translateX(3px) rotateY(90deg)", transformOrigin: "50% 50%" }} />
                {/* dorso blanco */}
                <div className="absolute inset-0 rounded-l-xl bg-white" style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg) translateZ(3px)" }}>
                  <div className="pointer-events-none absolute inset-0 rounded-l-xl" style={{ background: `linear-gradient(to left, rgba(0,0,0,${0.35 * (1 - cover.p)}), rgba(0,0,0,0) 60%)` }} />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      {nodes.length === pages.length &&
        pages.map((p, i) => createPortal(<div className="h-full w-full">{renderPage(p, twoPages ? (i % 2 ? "L" : "R") : "R")}</div>, nodes[i], `pg${i}`))}

      <div className="mt-4 flex items-center justify-center gap-4">
        <button onClick={() => go(-1)} disabled={current === 0} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-card text-xl font-bold disabled:opacity-30" aria-label="Hoja anterior">‹</button>
        <span className="min-w-24 text-center text-sm font-semibold text-muted">{label}</span>
        <button onClick={() => go(1)} disabled={atEnd} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-card text-xl font-bold disabled:opacity-30" aria-label="Hoja siguiente">›</button>
      </div>
      <p className="mt-1 text-center text-[11px] text-muted">Agarrá la hoja de la esquina y arrastrala</p>

      <style>{`
.rf-albpage{background:#fbf6ea;overflow:hidden}
.rf-albhost .stf__parent{margin:0 auto}
.rf-hide{visibility:hidden !important}
.rf-ready{animation:rfReady 1.4s ease-in-out infinite}
@keyframes rfReady{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}
.rf-stick{animation:rfStick .55s cubic-bezier(.2,1.4,.4,1) both}
@keyframes rfStick{0%{transform:scale(1.6) rotate(-14deg);opacity:0;box-shadow:0 30px 40px rgba(0,0,0,.35)}60%{opacity:1}100%{opacity:1}}
.rf-spark{background:radial-gradient(circle,rgba(255,255,255,.95),rgba(255,255,255,0) 60%);animation:rfSpark .7s .35s ease-out both}
@keyframes rfSpark{0%{opacity:0;transform:scale(.4)}40%{opacity:1}100%{opacity:0;transform:scale(1.6)}}
.rf-holo{background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.6) 45%,rgba(255,200,80,.25) 52%,transparent 62%);background-size:250% 100%;mix-blend-mode:screen;animation:rfHolo 2.6s linear infinite}
@keyframes rfHolo{0%{background-position:150% 0}100%{background-position:-100% 0}}
@media (prefers-reduced-motion: reduce){.rf-ready,.rf-stick,.rf-spark,.rf-holo{animation:none}}
`}</style>
    </div>
  );
}

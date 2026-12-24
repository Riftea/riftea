"use client";
// Álbum tipo libro: hojas con espacios numerados para pegar las figuritas y efecto de pasar página.
// En el celu se ve una hoja por vez; en pantallas grandes, el álbum abierto (dos hojas).
import { useEffect, useMemo, useRef, useState } from "react";
import { albumArt } from "@/lib/seed-albums";

const PER_PAGE = 6;
const FLIP_MS = 750;

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 900px)");
    const on = () => setWide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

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

export default function AlbumBook({ album, have, total, preview, onPaste, onZoom, freshIds, goToRef }) {
  const wide = useWide();
  const stickers = album.stickers;

  // Hojas: tapa, hojas con espacios y contratapa
  const pages = useMemo(() => {
    const out = [{ kind: "cover" }];
    for (let i = 0; i < stickers.length; i += PER_PAGE) out.push({ kind: "slots", items: stickers.slice(i, i + PER_PAGE), n: out.length });
    out.push({ kind: "back" });
    return out;
  }, [stickers]);

  // Vistas: en el celu una hoja; abierto, pares (izq, der). La tapa va sola a la derecha.
  const views = useMemo(() => {
    if (!wide) return pages.filter((p) => p.kind !== "back").map((p) => ({ L: null, R: p }));
    const v = [{ L: null, R: pages[0] }];
    for (let i = 1; i < pages.length; i += 2) v.push({ L: pages[i], R: pages[i + 1] || null });
    return v;
  }, [pages, wide]);

  const [view, setView] = useState(0);
  const [flip, setFlip] = useState(null); // { dir: 1 | -1, to }
  const cur = Math.min(view, views.length - 1);

  const turn = (to) => {
    if (flip || to < 0 || to >= views.length || to === cur) return;
    setFlip({ dir: to > cur ? 1 : -1, to });
    if (navigator.vibrate) navigator.vibrate(8);
    setTimeout(() => {
      setView(to);
      setFlip(null);
    }, FLIP_MS);
  };

  // Para que el álbum pueda ir a la hoja de una figurita antes de pegarla
  useEffect(() => {
    if (!goToRef) return;
    goToRef.current = (stickerId) =>
      new Promise((resolve) => {
        const idx = stickers.findIndex((s) => s.id === stickerId);
        const pageN = Math.floor(idx / PER_PAGE) + 1;
        const target = views.findIndex((v) => v.L?.n === pageN || v.R?.n === pageN);
        if (target < 0 || target === cur) return resolve();
        turn(target);
        setTimeout(resolve, FLIP_MS + 60);
      });
  });

  // Deslizar con el dedo
  const start = useRef(null);
  const onDown = (e) => (start.current = { x: e.clientX, y: e.clientY });
  const onUp = (e) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - s.y)) turn(cur + (dx < 0 ? 1 : -1));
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
    if (p.kind === "back")
      return (
        <Paper side={side}>
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-[#8a7a5c]">
            <div className="text-5xl">{have === total && total ? "🏆" : "📒"}</div>
            <div className="font-black">{have === total && total ? "¡Álbum completo!" : `Te faltan ${total - have}`}</div>
            <div className="text-xs">Los sobres se ganan jugando en Riftea.</div>
          </div>
        </Paper>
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

  const base = flip ? views[flip.to] : views[cur];
  const from = views[cur];
  // Lo que queda quieto mientras gira la hoja
  const under = flip
    ? flip.dir === 1
      ? { L: from.L, R: base.R }
      : { L: base.L, R: from.R }
    : from;
  // La hoja que gira: frente (derecha) y dorso (izquierda)
  const leaf = flip ? (flip.dir === 1 ? { front: from.R, back: base.L } : { front: base.R, back: from.L }) : null;
  const closed = !wide || (cur === 0 && !flip);

  return (
    <div className="select-none">
      <div className="flex justify-center" style={{ perspective: "2200px" }}>
        <div
          className="relative touch-pan-y"
          style={{ width: wide ? "min(900px, 94vw)" : "min(420px, 92vw)", aspectRatio: wide ? "2 / 1.35" : "1 / 1.35", transition: "transform .5s", transform: wide && cur === 0 && !flip ? "translateX(-25%)" : "none" }}
          onPointerDown={onDown}
          onPointerUp={onUp}
          onPointerCancel={() => (start.current = null)}
        >
          <div className={`absolute inset-0 grid ${wide ? "grid-cols-2" : "grid-cols-1"} rounded-xl ${closed ? "" : "shadow-[0_20px_50px_-15px_rgba(0,0,0,.45)]"}`}>
            {wide && <div className="h-full">{under.L ? renderPage(under.L, "L") : null}</div>}
            <div className={`h-full ${!under.L && closed ? "shadow-[0_20px_50px_-15px_rgba(0,0,0,.45)] rounded-r-xl" : ""}`}>{renderPage(under.R, "R")}</div>
          </div>

          {leaf && (
            <div
              className="absolute top-0 h-full"
              style={{ left: wide ? "50%" : 0, width: wide ? "50%" : "100%", transformStyle: "preserve-3d", transformOrigin: "left center", animation: `${flip.dir === 1 ? "rfFlipF" : "rfFlipB"} ${FLIP_MS}ms cubic-bezier(.45,.05,.35,1) forwards` }}
            >
              <div className="absolute inset-0" style={{ backfaceVisibility: "hidden" }}>
                {renderPage(leaf.front, "R")}
                <div className="rf-shade pointer-events-none absolute inset-0 rounded-r-xl" style={{ animationDirection: flip.dir === 1 ? "normal" : "reverse" }} />
              </div>
              <div className="absolute inset-0" style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>
                {wide && leaf.back ? renderPage(leaf.back, "L") : <div className="h-full w-full rounded-l-xl bg-[#f1e9d7]" />}
                <div className="rf-shade pointer-events-none absolute inset-0 rounded-l-xl" style={{ animationDirection: flip.dir === 1 ? "reverse" : "normal" }} />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-4">
        <button onClick={() => turn(cur - 1)} disabled={cur === 0} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-card text-xl font-bold disabled:opacity-30" aria-label="Hoja anterior">‹</button>
        <span className="min-w-24 text-center text-sm font-semibold text-muted">
          {cur === 0 ? "Tapa" : wide ? `Hojas ${views[cur].L?.n ?? ""}${views[cur].R?.n ? `–${views[cur].R.n}` : ""}` : `Hoja ${views[cur].R?.n}`}
        </span>
        <button onClick={() => turn(cur + 1)} disabled={cur >= views.length - 1} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-card text-xl font-bold disabled:opacity-30" aria-label="Hoja siguiente">›</button>
      </div>

      <style>{`
@keyframes rfFlipF{from{transform:rotateY(0)}to{transform:rotateY(-180deg)}}
@keyframes rfFlipB{from{transform:rotateY(-180deg)}to{transform:rotateY(0)}}
.rf-shade{background:linear-gradient(to left,rgba(0,0,0,.28),rgba(0,0,0,0) 70%);animation:rfShade ${FLIP_MS}ms ease forwards;opacity:0}
@keyframes rfShade{0%{opacity:0}50%{opacity:1}100%{opacity:0}}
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

"use client";
// Modo "Hacer la actividad": se dibuja/escribe sobre la hoja del PDF.
// Lo dibujado queda guardado en este dispositivo (IndexedDB), hoja por hoja.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getDraft, saveDraft, deleteDraft } from "@/lib/draft-store";

export const OVERLAY_W = 1240; // resolución fija del dibujo (se adapta a cualquier pantalla)
// Por usuario y por libro: en un dispositivo compartido cada cuenta ve solo lo suyo
export const drawKey = (userId, productId, i) => `dibujo:${userId || "anon"}:${productId}:${i}`;

const COLORS = ["#111827", "#e11d48", "#f97316", "#facc15", "#16a34a", "#2563eb", "#9333ea", "#a16207"];
// Figuras: se marca un punto, se arrastra y se suelta donde termina (como en Paint)
const SHAPES = ["line", "rect", "ellipse"];

function ShapeIcon({ kind }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round" };
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      {kind === "line" && <line x1="3" y1="17" x2="17" y2="3" {...common} />}
      {kind === "rect" && <rect x="3" y="4.5" width="14" height="11" rx="1" {...common} />}
      {kind === "ellipse" && <ellipse cx="10" cy="10" rx="7.5" ry="5.5" {...common} />}
    </svg>
  );
}

function drawShape(ctx, kind, a, b) {
  ctx.beginPath();
  if (kind === "line") {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  } else if (kind === "rect") {
    ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  } else {
    const rx = Math.abs(b.x - a.x) / 2;
    const ry = Math.abs(b.y - a.y) / 2;
    ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.max(rx, 0.5), Math.max(ry, 0.5), 0, 0, Math.PI * 2);
  }
  ctx.stroke();
}

const ZOOMS = [1, 1.5, 2, 3];
const ZOOM_MAX = 3;

const SIZES = [
  { v: 6, label: "Fino" },
  { v: 14, label: "Medio" },
  { v: 28, label: "Grueso" },
];

export default function DrawPage({ doc, userId, productId, index, numPages, onIndex, onClose, title }) {
  const stageRef = useRef(null);
  const bgRef = useRef(null);
  const inkRef = useRef(null);
  const drawing = useRef(null);
  const history = useRef([]);
  const redoStack = useRef([]);
  const sheetRef = useRef(null);
  const focusRef = useRef(null); // punto de la hoja a mantener en pantalla tras cambiar el zoom
  const pointers = useRef(new Set());
  const saveTimer = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [aspect, setAspect] = useState(0.707);
  const [tool, setTool] = useState("pen"); // pen | line | rect | ellipse | marker | eraser | hand
  const [zoom, setZoom] = useState(1); // 1 = hoja entera; más = agrandada (se mueve con 2 dedos o ✋)
  const [color, setColor] = useState(COLORS[1]);
  const [size, setSize] = useState(14);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [msg, setMsg] = useState("");

  const overlayH = Math.round(OVERLAY_W / aspect);

  // Tamaño en pantalla: la hoja entera, lo más grande posible
  const fit = useCallback(() => {
    const st = stageRef.current;
    if (!st) return;
    const W = st.clientWidth;
    const H = st.clientHeight;
    const fitW = Math.min(W, H * aspect);
    const w = Math.floor(fitW * zoom);
    setBox({ w, h: Math.floor(w / aspect) });
  }, [aspect, zoom]);

  useEffect(() => {
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [fit]);

  // Después de cambiar el zoom: dejar en pantalla el mismo punto de la hoja
  useLayoutEffect(() => {
    const f = focusRef.current;
    const st = stageRef.current;
    const sh = sheetRef.current;
    if (!f || !st || !sh || !box.w) return;
    focusRef.current = null;
    st.scrollLeft = sh.offsetLeft + f.fx * box.w - f.vx;
    st.scrollTop = sh.offsetTop + f.fy * box.h - f.vy;
  }, [box.w, box.h]);

  function zoomTo(next, center) {
    next = Math.max(1, Math.min(ZOOM_MAX, Math.round(next * 4) / 4));
    if (next < 1.15) next = 1;
    const st = stageRef.current;
    const sh = sheetRef.current;
    if (st && sh) {
      const sr = st.getBoundingClientRect();
      const c = center || { x: sr.left + st.clientWidth / 2, y: sr.top + st.clientHeight / 2 };
      const r = sh.getBoundingClientRect();
      focusRef.current = {
        fx: Math.max(0, Math.min(1, (c.x - r.left) / r.width)),
        fy: Math.max(0, Math.min(1, (c.y - r.top) / r.height)),
        vx: c.x - sr.left,
        vy: c.y - sr.top,
      };
    }
    if (next === 1 && tool === "hand") setTool("pen");
    setZoom(next);
  }
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;

  // Pellizcar con 2 dedos: zoom. Arrastrar con 2 dedos: mover la hoja. 1 dedo sigue dibujando.
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;
    let pinch = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    const onStart = (e) => {
      if (e.touches.length !== 2) return;
      cancelStrokeRef.current();
      const sh = sheetRef.current;
      const r = sh?.getBoundingClientRect();
      const c = mid(e.touches);
      if (sh && r) sh.style.transformOrigin = `${c.x - r.left}px ${c.y - r.top}px`;
      pinch = { d0: dist(e.touches), ratio: 1, c0: c, c, sl: st.scrollLeft, stp: st.scrollTop, rect: r };
    };
    const onMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const z = zoomStateRef.current;
      pinch.ratio = Math.max(1 / z, Math.min(ZOOM_MAX / z, dist(e.touches) / pinch.d0));
      pinch.c = mid(e.touches);
      st.scrollLeft = pinch.sl - (pinch.c.x - pinch.c0.x);
      st.scrollTop = pinch.stp - (pinch.c.y - pinch.c0.y);
      if (sheetRef.current) sheetRef.current.style.transform = `scale(${pinch.ratio})`;
    };
    const onEnd = (e) => {
      if (!pinch || e.touches.length >= 2) return;
      const { ratio, c } = pinch;
      pinch = null;
      const sh = sheetRef.current;
      if (sh) sh.style.transform = "";
      const z = zoomStateRef.current;
      if (Math.abs(ratio - 1) > 0.05) zoomToRef.current(z * ratio, c);
    };
    st.addEventListener("touchstart", onStart, { passive: true });
    st.addEventListener("touchmove", onMove, { passive: false });
    st.addEventListener("touchend", onEnd);
    st.addEventListener("touchcancel", onEnd);
    return () => {
      st.removeEventListener("touchstart", onStart);
      st.removeEventListener("touchmove", onMove);
      st.removeEventListener("touchend", onEnd);
      st.removeEventListener("touchcancel", onEnd);
    };
  }, [box.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomStateRef = useRef(zoom);
  zoomStateRef.current = zoom;

  // Fondo: la hoja del PDF
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const page = await doc.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      if (cancelled) return;
      setAspect(base.width / base.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.max(box.w, 300);
      // Tope de píxeles para no agotar la memoria del celular con mucho zoom
      const pxW = Math.min(targetW * dpr, 4096);
      const vp = page.getViewport({ scale: pxW / base.width });
      const c = bgRef.current;
      if (!c) return;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [doc, index, box.w]);

  // Capa de dibujo: cargar lo guardado de esta hoja
  useEffect(() => {
    const c = inkRef.current;
    if (!c) return;
    c.width = OVERLAY_W;
    c.height = overlayH;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.clearRect(0, 0, c.width, c.height);
    history.current = [];
    redoStack.current = [];
    setCanUndo(false);
    setCanRedo(false);
    let alive = true;
    getDraft(drawKey(userId, productId, index)).then((d) => {
      if (!alive || !(d?.png instanceof Blob)) return;
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(d.png);
    });
    return () => {
      alive = false;
    };
  }, [userId, productId, index, overlayH, box.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = useCallback(() => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      inkRef.current?.toBlob((png) => png && saveDraft(drawKey(userId, productId, index), { png }), "image/png");
    }, 400);
  }, [userId, productId, index]);

  const point = (e) => {
    const r = inkRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * OVERLAY_W, y: ((e.clientY - r.top) / r.height) * overlayH };
  };

  // ✋ con mouse: arrastrar mueve la hoja (con el dedo lo hace el navegador)
  const pan = useRef(null);
  // Si apoya un segundo dedo mientras dibuja, es un pellizco: se descarta el trazo empezado
  const cancelStroke = () => {
    const d = drawing.current;
    if (!d) return;
    drawing.current = null;
    const prev = history.current.pop();
    const ctx = inkRef.current?.getContext("2d");
    if (prev && ctx) ctx.putImageData(prev, 0, 0);
    if (ctx) {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    setCanUndo(history.current.length > 0);
  };
  const cancelStrokeRef = useRef(cancelStroke);
  cancelStrokeRef.current = cancelStroke;

  const down = (e) => {
    pointers.current.add(e.pointerId);
    if (e.pointerType === "touch" && pointers.current.size > 1) {
      cancelStroke();
      return;
    }
    if (tool === "hand") {
      if (e.pointerType === "mouse") {
        const st = stageRef.current;
        pan.current = { x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
      return;
    }
    e.preventDefault();
    const c = inkRef.current;
    c.setPointerCapture?.(e.pointerId);
    const ctx = c.getContext("2d");
    const snap = ctx.getImageData(0, 0, c.width, c.height);
    history.current.push(snap);
    if (history.current.length > 25) history.current.shift();
    redoStack.current = [];
    setCanUndo(true);
    setCanRedo(false);
    const p = point(e);
    drawing.current = { last: p, id: e.pointerId };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (SHAPES.includes(tool)) {
      // Figura: se guarda el punto de inicio y la hoja como estaba, para redibujar mientras se arrastra
      drawing.current = { id: e.pointerId, start: p, base: snap, shape: tool };
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      return;
    }
    if (tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
      ctx.lineWidth = size * 2.2;
      ctx.globalAlpha = 1;
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = color;
      ctx.lineWidth = tool === "marker" ? size * 2.4 : size;
      ctx.globalAlpha = tool === "marker" ? 0.35 : 1;
    }
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.01, p.y + 0.01);
    ctx.stroke();
  };
  const move = (e) => {
    if (pan.current) {
      const st = stageRef.current;
      st.scrollLeft = pan.current.l - (e.clientX - pan.current.x);
      st.scrollTop = pan.current.t - (e.clientY - pan.current.y);
      return;
    }
    if (!drawing.current || drawing.current.id !== e.pointerId) return;
    e.preventDefault();
    const ctx = inkRef.current.getContext("2d");
    const p = point(e);
    if (drawing.current.shape) {
      ctx.putImageData(drawing.current.base, 0, 0);
      drawShape(ctx, drawing.current.shape, drawing.current.start, p);
      drawing.current.end = p;
      return;
    }
    ctx.beginPath();
    ctx.moveTo(drawing.current.last.x, drawing.current.last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    drawing.current.last = p;
  };
  const up = (e) => {
    if (e?.pointerId != null) pointers.current.delete(e.pointerId);
    pan.current = null;
    if (!drawing.current) return;
    const d = drawing.current;
    drawing.current = null;
    // Figura sin arrastrar (un toque): no dejar nada y sacar el paso del historial
    if (d.shape && !d.end) {
      history.current.pop();
      setCanUndo(history.current.length > 0);
      return;
    }
    const ctx = inkRef.current.getContext("2d");
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    persist();
  };

  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    const c = inkRef.current;
    const ctx = c.getContext("2d");
    redoStack.current.push(ctx.getImageData(0, 0, c.width, c.height));
    ctx.putImageData(prev, 0, 0);
    setCanUndo(history.current.length > 0);
    setCanRedo(true);
    persist();
  };

  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    const c = inkRef.current;
    const ctx = c.getContext("2d");
    history.current.push(ctx.getImageData(0, 0, c.width, c.height));
    ctx.putImageData(next, 0, 0);
    setCanUndo(true);
    setCanRedo(redoStack.current.length > 0);
    persist();
  };

  const clearAll = () => {
    if (!window.confirm("¿Borrar todo lo dibujado en esta hoja?")) return;
    const c = inkRef.current;
    history.current.push(c.getContext("2d").getImageData(0, 0, c.width, c.height));
    redoStack.current = [];
    setCanUndo(true);
    setCanRedo(false);
    c.getContext("2d").clearRect(0, 0, c.width, c.height);
    deleteDraft(drawKey(userId, productId, index));
  };

  const exportImage = async () => {
    const bg = bgRef.current;
    const out = document.createElement("canvas");
    out.width = bg.width;
    out.height = bg.height;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(bg, 0, 0);
    ctx.drawImage(inkRef.current, 0, 0, out.width, out.height);
    const blob = await new Promise((r) => out.toBlob(r, "image/png"));
    const name = `${(title || "actividad").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "actividad"} - hoja ${index + 1}.png`;
    const file = new File([blob], name, { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return;
      }
    } catch {}
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg("Imagen guardada");
    setTimeout(() => setMsg(""), 1800);
  };

  const toolBtn = (active) =>
    `h-10 min-w-10 px-2 shrink-0 whitespace-nowrap rounded-xl text-sm font-semibold flex items-center justify-center gap-1 ${active ? "bg-white text-slate-900" : "bg-white/10 hover:bg-white/20"}`;

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-[#2a2433]">
      {/* Herramientas */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 px-2 py-1.5 bg-black/35">
        <button onClick={onClose} className={toolBtn(false)} title="Volver al libro">📖</button>
        <span className="mx-0.5 h-6 w-px bg-white/20 shrink-0 hidden sm:block" />
        <button onClick={() => setTool("pen")} className={toolBtn(tool === "pen")} title="Lápiz">✏️</button>
        <button onClick={() => setTool("line")} className={toolBtn(tool === "line")} title="Línea recta">
          <ShapeIcon kind="line" />
        </button>
        <button onClick={() => setTool("rect")} className={toolBtn(tool === "rect")} title="Rectángulo">
          <ShapeIcon kind="rect" />
        </button>
        <button onClick={() => setTool("ellipse")} className={toolBtn(tool === "ellipse")} title="Óvalo">
          <ShapeIcon kind="ellipse" />
        </button>
        <button onClick={() => setTool("marker")} className={toolBtn(tool === "marker")} title="Resaltador">🖍️</button>
        <button onClick={() => setTool("eraser")} className={toolBtn(tool === "eraser")} title="Goma">🧽</button>
        <span className="mx-0.5 h-6 w-px bg-white/20 shrink-0 hidden sm:block" />
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => {
              setColor(c);
              if (tool === "eraser") setTool("pen");
            }}
            className={`h-8 w-8 shrink-0 rounded-full ring-2 ${color === c && tool !== "eraser" ? "ring-white scale-110" : "ring-white/20"}`}
            style={{ background: c }}
            aria-label={`Color ${c}`}
          />
        ))}
        <span className="mx-0.5 h-6 w-px bg-white/20 shrink-0 hidden sm:block" />
        {SIZES.map((s) => (
          <button key={s.v} onClick={() => setSize(s.v)} className={toolBtn(size === s.v)} title={s.label}>
            <span className="rounded-full bg-current" style={{ width: Math.max(4, s.v / 2), height: Math.max(4, s.v / 2) }} />
          </button>
        ))}
        <span className="mx-0.5 h-6 w-px bg-white/20 shrink-0 hidden sm:block" />
        <div className="flex shrink-0 items-center rounded-xl bg-white/10">
          <button
            onClick={() => zoomTo([...ZOOMS].reverse().find((z) => z < zoom - 0.01) ?? 1)}
            disabled={zoom <= 1}
            className="h-10 w-9 rounded-l-xl text-lg font-bold hover:bg-white/20 disabled:opacity-30"
            title="Achicar"
          >
            −
          </button>
          <span className="w-11 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            onClick={() => zoomTo(ZOOMS.find((z) => z > zoom + 0.01) ?? ZOOM_MAX)}
            disabled={zoom >= ZOOM_MAX}
            className="h-10 w-9 rounded-r-xl text-lg font-bold hover:bg-white/20 disabled:opacity-30"
            title="Agrandar"
          >
            +
          </button>
        </div>
        {zoom > 1 && (
          <button onClick={() => setTool("hand")} className={toolBtn(tool === "hand")} title="Mover la hoja">✋</button>
        )}
        <span className="mx-0.5 h-6 w-px bg-white/20 shrink-0 hidden sm:block" />
        <button onClick={undo} disabled={!canUndo} className={`${toolBtn(false)} disabled:opacity-30`} title="Deshacer">↶</button>
        <button onClick={redo} disabled={!canRedo} className={`${toolBtn(false)} disabled:opacity-30`} title="Rehacer">↷</button>
        <button onClick={clearAll} className={toolBtn(false)} title="Borrar la hoja">🗑️</button>
        <button onClick={exportImage} className={`${toolBtn(false)} whitespace-nowrap`} title="Guardar como imagen">💾 Imagen</button>
      </div>

      {/* Hoja */}
      <div
        ref={stageRef}
        className={`relative flex-1 min-h-0 m-2 flex ${zoom > 1 ? "items-start justify-start overflow-auto overscroll-contain" : "items-center justify-center"}`}
      >
        {box.w > 0 && (
          <div ref={sheetRef} className="relative bg-white shadow-2xl shrink-0 will-change-transform" style={{ width: box.w, height: box.h }}>
            <canvas ref={bgRef} className="absolute inset-0 h-full w-full" />
            <canvas
              ref={inkRef}
              className="absolute inset-0 h-full w-full"
              style={{
                touchAction: tool === "hand" ? "pan-x pan-y" : "none",
                cursor: tool === "hand" ? "grab" : tool === "eraser" ? "cell" : "crosshair",
              }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onPointerLeave={up}
            />
          </div>
        )}
        {msg && <div className="absolute bottom-3 rounded-full bg-black/70 px-3 py-1.5 text-sm">{msg}</div>}
      </div>

      {/* Cambiar de hoja */}
      <div className="flex items-center justify-center gap-4 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <button onClick={() => onIndex(index - 1)} disabled={index === 0} className="h-10 w-10 rounded-full bg-white/10 text-xl disabled:opacity-30" aria-label="Hoja anterior">‹</button>
        <span className="text-xs tabular-nums text-white/70">Hoja {index + 1} de {numPages}</span>
        <button onClick={() => onIndex(index + 1)} disabled={index >= numPages - 1} className="h-10 w-10 rounded-full bg-white/10 text-xl disabled:opacity-30" aria-label="Hoja siguiente">›</button>
      </div>
    </div>
  );
}

"use client";
// Un solo cuadro para la imagen del premio:
// - clic → elegir archivo · soltar una imagen → se carga · 📋 → pegar lo copiado (o Ctrl+V)
// - después se encuadra arrastrando la imagen dentro del cuadrado y con zoom (ruedita o barra)
// - el resultado se exporta solo como WebP cuadrado
import { edgeColorOf } from "@/lib/edge-color";
import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeImageFile } from "@/components/ui/ImagePasteDrop";

const OUT_SIZE = 1080;
const MAX_ZOOM = 4;

/**
 * Saca bordes lisos (franjas negras o blancas, ej. miniaturas de YouTube o capturas con barras).
 * Solo recorta si las franjas son claras y la imagen sigue teniendo al menos la mitad.
 */
async function trimBorders(file) {
  try {
    const bmp = await createImageBitmap(file);
    const W = bmp.width, H = bmp.height;
    const scale = Math.min(1, 400 / Math.max(W, H));
    const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const px = (x, y) => {
      const i = (y * w + x) * 4;
      return [d[i], d[i + 1], d[i + 2]];
    };
    const ref = px(0, 0);
    const solid = (rgb) => rgb.every((v, k) => Math.abs(v - ref[k]) < 24) && (Math.max(...ref) < 40 || Math.min(...ref) > 225);
    const rowSolid = (y) => { for (let x = 0; x < w; x += 2) if (!solid(px(x, y))) return false; return true; };
    const colSolid = (x) => { for (let y = 0; y < h; y += 2) if (!solid(px(x, y))) return false; return true; };
    let top = 0, bottom = h - 1, left = 0, right = w - 1;
    while (top < bottom && rowSolid(top)) top++;
    while (bottom > top && rowSolid(bottom)) bottom--;
    while (left < right && colSolid(left)) left++;
    while (right > left && colSolid(right)) right--;
    const cw = right - left + 1, ch = bottom - top + 1;
    const trimmed = top + (h - 1 - bottom) + left + (w - 1 - right);
    if (trimmed < Math.min(w, h) * 0.04 || cw < w * 0.5 || ch < h * 0.5) return file;
    const sx = Math.round(left / scale), sy = Math.round(top / scale);
    const sw = Math.round(cw / scale), sh = Math.round(ch / scale);
    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    out.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob = await new Promise((r) => out.toBlob(r, "image/png"));
    return blob ? new File([blob], "imagen.png", { type: "image/png" }) : file;
  } catch {
    return file;
  }
}

// aspect = ancho / alto del recorte (1 = cuadrado; 2/3 = tapa vertical tipo libro)
export default function ImageFramer({ initialUrl = "", onChange, disabled = false, label = "Imagen del premio", aspect = 1, fileName = "premio.webp", maxWidthClass = "max-w-sm", globalPaste = true, round = false, outWidth = OUT_SIZE, initialFile = null, hint = "" }) {
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const imgRef = useRef(null);
  const edgeRef = useRef(null); // color del borde de la foto, para rellenar lo que sobra
  const [edge, setEdge] = useState(null);
  const [flash, setFlash] = useState(0);
  const drag = useRef(null);
  const exportTimer = useRef(null);

  const [src, setSrc] = useState(""); // imagen nueva (blob URL) en edición
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [box, setBox] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [over, setOver] = useState(false);
  const [msg, setMsg] = useState("");
  const [removed, setRemoved] = useState(false);

  // Tamaño del cuadro
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox(el.clientWidth));
    ro.observe(el);
    setBox(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => () => src && URL.revokeObjectURL(src), [src]);

  // Geometría: zoom 1 = la imagen cubre el cuadro; se puede alejar hasta verla entera (fondo blanco)
  const boxH = box / aspect;
  const base = nat.w && box ? Math.max(box / nat.w, boxH / nat.h) : 1;
  const minZoom = nat.w && box ? Math.min(1, Math.min(box / nat.w, boxH / nat.h) / base) : 1;
  const w = nat.w * base * zoom;
  const h = nat.h * base * zoom;
  const clamp = useCallback(
    (o, z = zoom) => {
      const ww = nat.w * base * z;
      const hh = nat.h * base * z;
      const mx = Math.abs(ww - box) / 2;
      const my = Math.abs(hh - boxH) / 2;
      return { x: Math.max(-mx, Math.min(mx, o.x)), y: Math.max(-my, Math.min(my, o.y)) };
    },
    [nat, base, box, boxH, zoom]
  );

  // Exporta el encuadre (con pausa, para no generar un archivo por cada pixel movido)
  const scheduleExport = useCallback(
    (z, o, n = nat) => {
      clearTimeout(exportTimer.current);
      exportTimer.current = setTimeout(async () => {
        const img = imgRef.current;
        if (!img || !box || !n.w) return;
        const outW = outWidth;
        const outH = Math.round(outWidth / aspect);
        const b = Math.max(box / n.w, box / aspect / n.h);
        const k = outW / box;
        const ww = n.w * b * z * k;
        const hh = n.h * b * z * k;
        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        // Lo que sobra alrededor se rellena con el color del borde de la foto (si es liso), si no blanco
        ctx.fillStyle = edgeRef.current || "#ffffff";
        ctx.fillRect(0, 0, outW, outH);
        ctx.imageSmoothingQuality = "high";
        const dx = (outW - ww) / 2 + o.x * k;
        const dy = (outH - hh) / 2 + o.y * k;
        ctx.drawImage(img, dx, dy, ww, hh);
        // Bordes suaves: si sobra espacio, el borde de la foto se funde con el relleno (no se ve "un recuadro pegado")
        const bgc = edgeRef.current;
        if (bgc) {
          const m = bgc.match(/\d+/g);
          const rgba = (a) => `rgba(${m[0]}, ${m[1]}, ${m[2]}, ${a})`;
          const F = Math.round(Math.min(ww, hh) * 0.06);
          const fade = (x0, y0, x1, y1, rx, ry, rw, rh) => {
            const g = ctx.createLinearGradient(x0, y0, x1, y1);
            g.addColorStop(0, rgba(1));
            g.addColorStop(1, rgba(0));
            ctx.fillStyle = g;
            ctx.fillRect(rx, ry, rw, rh);
          };
          if (dy > 1) fade(0, dy, 0, dy + F, dx, dy, ww, F);
          if (dy + hh < outH - 1) fade(0, dy + hh, 0, dy + hh - F, dx, dy + hh - F, ww, F);
          if (dx > 1) fade(dx, 0, dx + F, 0, dx, dy, F, hh);
          if (dx + ww < outW - 1) fade(dx + ww, 0, dx + ww - F, 0, dx + ww - F, dy, F, hh);
        }
        const blob = await new Promise((r) => canvas.toBlob(r, "image/webp", 0.9));
        if (blob) onChange?.(new File([blob], fileName, { type: "image/webp" }));
      }, 350);
    },
    [box, nat, onChange, aspect, fileName, outWidth]
  );

  async function load(raw) {
    const n = await normalizeImageFile(raw);
    const f = n ? await trimBorders(n) : n;
    if (!f) {
      setMsg("No pude leer esa imagen. Probá con JPG o PNG.");
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      setMsg("La imagen pesa más de 15 MB.");
      return;
    }
    setMsg("");
    setRemoved(false);
    setZoom(1);
    setOff({ x: 0, y: 0 });
    setNat({ w: 0, h: 0 });
    setSrc(URL.createObjectURL(f));
    setFlash(Date.now()); // barrido verde: "imagen cargada"
  }

  // Imagen que llega ya elegida (soltada o pegada antes de abrir el editor): se carga para encuadrar
  useEffect(() => {
    if (initialFile) load(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  // Ctrl+V en cualquier lugar de la página (solo si lo copiado es una imagen)
  useEffect(() => {
    if (disabled || !globalPaste) return;
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
      if (!item) return;
      e.preventDefault();
      load(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, globalPaste]);

  async function pasteFromClipboard(e) {
    e.stopPropagation();
    try {
      if (!navigator.clipboard?.read) throw new Error("Usá Ctrl+V para pegar.");
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith("image/"));
        if (type) return load(new File([await it.getType(type)], "imagen", { type }));
      }
      setMsg("No hay ninguna imagen copiada (clic derecho sobre una imagen → Copiar imagen).");
    } catch (err) {
      setMsg(err?.name === "NotAllowedError" ? "Permití el portapapeles o usá Ctrl+V." : err.message);
    }
  }

  async function onDrop(e) {
    e.preventDefault();
    setOver(false);
    const dt = e.dataTransfer;
    const f = [...(dt.files || [])].find((x) => x.type.startsWith("image/"));
    if (f) return load(f);
    const url = (dt.getData("text/uri-list") || dt.getData("text/plain") || "").trim();
    if (/^https?:\/\//i.test(url)) {
      try {
        const blob = await (await fetch(url)).blob();
        if (blob.type.startsWith("image/")) return load(new File([blob], "imagen", { type: blob.type }));
      } catch {}
      setMsg("Esa página no deja copiar la imagen. Usá clic derecho → Copiar imagen y Ctrl+V.");
    }
  }

  // Arrastrar para encuadrar; un clic sin moverse abre el selector de archivos
  function onPointerDown(e) {
    if (disabled) return;
    drag.current = { x: e.clientX, y: e.clientY, o: off, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e) {
    const d = drag.current;
    if (!d || !src) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (d.moved) setOff(clamp({ x: d.o.x + dx, y: d.o.y + dy }));
  }
  function onPointerUp() {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) inputRef.current?.click();
    else scheduleExport(zoom, off);
  }

  function changeZoom(z) {
    const nz = Math.max(minZoom, Math.min(MAX_ZOOM, z));
    const no = clamp(off, nz);
    setZoom(nz);
    setOff(no);
    scheduleExport(nz, no);
  }

  // Ruedita del mouse = zoom (sin mover la página)
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !src) return;
    const onWheel = (e) => {
      e.preventDefault();
      changeZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  const showing = src || (!removed && initialUrl);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-fg">{label}</span>
        {src && <span className="text-xs text-muted whitespace-nowrap">Arrastrá para mover</span>}
      </div>
      {hint && <p className="-mt-1 text-xs text-muted">{hint}</p>}

      <div
        ref={boxRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        style={{ aspectRatio: String(aspect), ...(src && edge ? { background: edge } : {}) }}
        className={`group relative w-full ${maxWidthClass} overflow-hidden ${round ? "rounded-full mx-auto" : "rounded-2xl"} border-2 select-none touch-none ${
          over ? "border-orange-400 ring-4 ring-orange-400/30" : showing ? "border-line" : "border-dashed border-line"
        } ${src ? "cursor-grab active:cursor-grabbing bg-white" : "cursor-pointer bg-card"} ${disabled ? "opacity-50 pointer-events-none" : ""}`}
        title={src ? "Arrastrá para encuadrar" : "Hacé clic para elegir una imagen, o soltala acá"}
      >
        {/* Confirmación: barrido verde suave + ✓ al cargar una imagen nueva */}
        {flash > 0 && (
          <span key={flash} className="framer-ok pointer-events-none absolute inset-0 z-20" aria-hidden="true">
            <span className="framer-ok-sweep absolute inset-y-0 -left-1/2 w-1/2" />
            <span className="framer-ok-check absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-emerald-500 text-xl font-black text-white shadow-lg">
              ✓
            </span>
          </span>
        )}
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={src}
            alt=""
            draggable={false}
            onLoad={(e) => {
              const n = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight };
              setNat(n);
              try {
                edgeRef.current = edgeColorOf(e.currentTarget);
              } catch {
                edgeRef.current = null;
              }
              setEdge(edgeRef.current);
              // Arranca mostrando la imagen entera (nada cortado); con + se acerca
              const bh = box / aspect;
              const z0 = box ? Math.min(1, Math.min(box / n.w, bh / n.h) / Math.max(box / n.w, bh / n.h)) : 1;
              setZoom(z0);
              scheduleExport(z0, { x: 0, y: 0 }, n);
            }}
            className="absolute max-w-none pointer-events-none"
            style={
              nat.w
                ? { width: w, height: h, left: (box - w) / 2 + off.x, top: (boxH - h) / 2 + off.y }
                : { opacity: 0 }
            }
          />
        ) : showing ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={initialUrl} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover pointer-events-none" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center text-muted px-6">
            <span className="text-4xl">🖼️</span>
            <b>Hacé clic o soltá una imagen</b>
            <span className="text-xs text-muted">También podés pegarla con Ctrl+V</span>
          </div>
        )}

        {/* Guía de encuadre */}
        {src && <div className="pointer-events-none absolute inset-0 opacity-0 group-active:opacity-100 transition bg-[linear-gradient(to_right,transparent_33%,rgba(255,255,255,.35)_33%,rgba(255,255,255,.35)_calc(33%+1px),transparent_calc(33%+1px),transparent_66%,rgba(255,255,255,.35)_66%,rgba(255,255,255,.35)_calc(66%+1px),transparent_calc(66%+1px)),linear-gradient(to_bottom,transparent_33%,rgba(255,255,255,.35)_33%,rgba(255,255,255,.35)_calc(33%+1px),transparent_calc(33%+1px),transparent_66%,rgba(255,255,255,.35)_66%,rgba(255,255,255,.35)_calc(66%+1px),transparent_calc(66%+1px))]" />}

        {/* Botoncitos en la esquina */}
        <div
          className={`absolute flex gap-1.5 ${round ? "left-1/2 -translate-x-1/2 bottom-3" : "right-2 top-2"}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={pasteFromClipboard}
            title="Pegar imagen copiada"
            className="h-8 w-8 rounded-full bg-black/60 text-white text-sm backdrop-blur hover:bg-black/80"
          >
            📋
          </button>
          {showing && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSrc("");
                setRemoved(true);
                onChange?.(null);
              }}
              title="Quitar imagen"
              className="h-8 w-8 rounded-full bg-black/60 text-white text-sm backdrop-blur hover:bg-black/80"
            >
              ✕
            </button>
          )}
        </div>
        {showing && !src && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 text-center text-xs text-white opacity-0 transition group-hover:opacity-100">
            Clic para cambiar · soltá o pegá otra imagen
          </div>
        )}
      </div>

      {src && nat.w > 0 && (
        <div className="flex max-w-sm items-center gap-3">
          <span className="text-xs text-muted">−</span>
          <input
            type="range"
            min={minZoom}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => changeZoom(parseFloat(e.target.value))}
            className="flex-1 accent-orange-500"
            aria-label="Zoom"
          />
          <span className="text-xs text-muted">+</span>
        </div>
      )}
      {msg && <p className="text-xs text-amber-700 dark:text-amber-300">{msg}</p>}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) load(f);
        }}
      />
    </div>
  );
}

"use client";
// Lector tipo libro: el PDF se ve dentro de Riftea y las hojas se pasan con efecto de página.
// En el celular vertical muestra una hoja; acostado (o en compu) muestra el libro abierto.
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import DrawPage, { drawKey } from "@/components/reader/DrawPage";
import { getDraft } from "@/lib/draft-store";

const WORKER = "/vendor/pdf.worker-4.10.38.min.mjs";

export default function LeerPage() {
  const { id } = useParams();
  const router = useRouter();
  const stageRef = useRef(null); // zona disponible
  const hostRef = useRef(null); // donde vive el libro (lo maneja page-flip, no React)
  const pdfRef = useRef(null);
  const flipRef = useRef(null);
  const renderedRef = useRef(new Map()); // índice → ancho con el que se dibujó
  const pagesRef = useRef([]);
  const sizeRef = useRef({ w: 0, h: 0 });
  const currentRef = useRef(0); // índice que maneja page-flip (en libro abierto, la hoja izquierda)
  const exactRef = useRef(0); // la hoja exacta que estaba mirando (para no perderla al girar)
  const spreadRef = useRef(false);
  const silentRef = useRef(false); // true mientras movemos el libro por código (no es el chico pasando hojas)
  const { data: session } = useSession();
  const userId = session?.user?.id || "";

  const [meta, setMeta] = useState(null); // { title }
  const [error, setError] = useState("");
  const [numPages, setNumPages] = useState(0);
  const [current, setCurrent] = useState(0);
  const [spread, setSpread] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [drawIndex, setDrawIndex] = useState(null); // hoja abierta en modo actividad
  // Zoom para textos chicos: con zoom se ve una hoja grande que se arrastra; ‹ › siguen pasando hojas
  const ZOOMS = [1, 1.5, 2, 3];
  const [zoom, setZoom] = useState(1);
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoomRef = useRef(1);
  const zoomIndexRef = useRef(0);
  useEffect(() => {
    zoomRef.current = zoom;
    zoomIndexRef.current = zoomIndex;
  }, [zoom, zoomIndex]);
  const drawIndexRef = useRef(null);
  useEffect(() => {
    drawIndexRef.current = drawIndex;
  }, [drawIndex]);

  // 1) Pedir el link temporal y abrir el PDF
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/read/${id}`, { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        if (r.status === 401) return router.replace(`/auth/signin?callbackUrl=/leer/${id}`);
        if (!r.ok || !j?.url) throw new Error(j?.error || "No se pudo abrir el contenido");
        if (cancelled) return;
        setMeta({ title: j.title });
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
        const doc = await pdfjs.getDocument({ url: j.url, withCredentials: false }).promise;
        if (cancelled) return doc.destroy();
        pdfRef.current = doc;
        setNumPages(doc.numPages);
      } catch (e) {
        if (!cancelled) setError(e?.message || "No se pudo abrir el PDF");
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    })();
    return () => {
      cancelled = true;
      try { flipRef.current?.destroy(); } catch {}
      try { pdfRef.current?.destroy(); } catch {}
    };
  }, [id, router]);

  // Dibuja una hoja (y la vuelve a dibujar si el libro cambió de tamaño)
  const renderPage = useCallback(async (i) => {
    const doc = pdfRef.current;
    const el = pagesRef.current[i];
    if (!doc || !el || i < 0 || i >= doc.numPages) return;
    const targetW = Math.round(sizeRef.current.w);
    if (renderedRef.current.get(i) === targetW) return;
    renderedRef.current.set(i, targetW);
    const page = await doc.getPage(i + 1);
    const base = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const viewport = page.getViewport({ scale: (targetW * dpr) / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    // Lo que el chico dibujó en esa hoja (si hay), encima
    const ink = await getDraft(drawKey(userId, id, i));
    if (ink?.png instanceof Blob) {
      const bmp = await createImageBitmap(ink.png).catch(() => null);
      if (bmp) canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    }
    if (renderedRef.current.get(i) !== targetW) return; // llegó tarde: ya cambió el tamaño
    el.querySelector(".pg-canvas")?.replaceChildren(canvas);
    el.querySelector(".pg-wait")?.remove();
  }, [id, userId]);

  // Dibuja las hojas cercanas y libera las lejanas (libros de cientos de hojas)
  const renderAround = useCallback(
    (i) => {
      for (let k = i - 2; k <= i + 4; k++) renderPage(k);
      for (const k of [...renderedRef.current.keys()]) {
        if (k < i - 8 || k > i + 10) {
          renderedRef.current.delete(k);
          const el = pagesRef.current[k];
          el?.querySelector(".pg-canvas")?.replaceChildren();
        }
      }
    },
    [renderPage]
  );

  // 2) Armar el libro (y rearmarlo al girar el teléfono o cambiar el tamaño)
  const build = useCallback(async () => {
    const doc = pdfRef.current;
    const stage = stageRef.current;
    const host = hostRef.current;
    if (!doc || !stage || !host) return;

    const first = await doc.getPage(1);
    const vp = first.getViewport({ scale: 1 });
    const aspect = vp.width / vp.height;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    const twoPages = W > H && W >= 560 && doc.numPages > 1;
    let pw = twoPages ? Math.min(W / 2, H * aspect) : Math.min(W, H * aspect);
    let ph = pw / aspect;
    pw = Math.floor(pw);
    ph = Math.floor(ph);
    if (pw === sizeRef.current.w && ph === sizeRef.current.h && flipRef.current) return;
    sizeRef.current = { w: pw, h: ph };
    renderedRef.current = new Map();
    setSpread(twoPages);
    spreadRef.current = twoPages;

    const keep = exactRef.current;
    try { flipRef.current?.destroy(); } catch {}
    flipRef.current = null;

    // Contenedor nuevo para page-flip (destroy() se lleva el anterior)
    host.replaceChildren();
    const book = document.createElement("div");
    host.appendChild(book);
    const pages = [];
    for (let i = 0; i < doc.numPages; i++) {
      const pg = document.createElement("div");
      pg.className = "rf-page";
      pg.innerHTML = `<div class="pg-canvas"></div><div class="pg-wait">Cargando hoja ${i + 1}…</div>`;
      book.appendChild(pg);
      pages.push(pg);
    }
    pagesRef.current = pages;

    const { PageFlip } = await import("page-flip");
    const flip = new PageFlip(book, {
      width: pw,
      height: ph,
      size: "fixed",
      showCover: twoPages && doc.numPages > 2,
      usePortrait: !twoPages,
      autoSize: false,
      drawShadow: true,
      maxShadowOpacity: 0.45,
      flippingTime: 650,
      mobileScrollSupport: false,
      showPageCorners: twoPages,
      // En una hoja el gesto lo manejamos nosotros (el de page-flip no pasa hacia adelante)
      useMouseEvents: twoPages,
    });
    flip.loadFromHTML(pages);
    flip.on("flip", (e) => {
      currentRef.current = e.data;
      if (!silentRef.current) exactRef.current = e.data;
      setCurrent(e.data);
      renderAround(e.data);
    });
    flipRef.current = flip;
    silentRef.current = true;
    if (keep > 0) flip.turnToPage(Math.min(keep, doc.numPages - 1));
    setTimeout(() => (silentRef.current = false), 0);
    currentRef.current = flip.getCurrentPageIndex();
    setCurrent(currentRef.current);
    renderAround(currentRef.current);
  }, [renderAround]);

  useEffect(() => {
    if (!numPages) return;
    build();
    let t;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(build, 250);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, [numPages, build]);

  // Deslizar para pasar la hoja en modo una hoja
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !numPages) return;
    let start = null;
    const onDown = (e) => {
      if (spreadRef.current || drawIndexRef.current !== null || zoomRef.current > 1) return;
      start = { x: e.clientX, y: e.clientY, t: Date.now() };
    };
    const onUp = (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const fast = Date.now() - start.t < 800;
      start = null;
      const flip = flipRef.current;
      if (!flip || Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2 || !fast) return;
      if (flip.getState?.() === "flipping") return;
      if (dx < 0) flip.flipNext();
      else flip.flipPrev();
    };
    const cancel = () => (start = null);
    stage.addEventListener("pointerdown", onDown, true);
    stage.addEventListener("pointerup", onUp, true);
    stage.addEventListener("pointercancel", cancel, true);
    return () => {
      stage.removeEventListener("pointerdown", onDown, true);
      stage.removeEventListener("pointerup", onUp, true);
      stage.removeEventListener("pointercancel", cancel, true);
    };
  }, [numPages]);

  // Flechas del teclado
  useEffect(() => {
    const onKey = (e) => {
      if (zoomRef.current > 1) {
        if (e.key === "ArrowRight") goZoomPage(zoomIndexRef.current + 1);
        if (e.key === "ArrowLeft") goZoomPage(zoomIndexRef.current - 1);
        return;
      }
      if (e.key === "ArrowRight") flipRef.current?.flipNext();
      if (e.key === "ArrowLeft") flipRef.current?.flipPrev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Pasar de hoja con zoom puesto
  function goZoomPage(i) {
    const n = pdfRef.current?.numPages || 0;
    if (!n) return;
    const next = Math.max(0, Math.min(n - 1, i));
    exactRef.current = next;
    setZoomIndex(next);
  }

  // Cambiar el zoom: al entrar, se abre la hoja que estaba mirando; al salir, el libro vuelve a esa hoja
  function changeZoom(dir) {
    const idx = ZOOMS.indexOf(zoom);
    const nextZoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, idx + dir))];
    if (nextZoom === zoom) return;
    if (zoom === 1) setZoomIndex(exactRef.current);
    if (nextZoom === 1) {
      const at = zoomIndexRef.current;
      silentRef.current = true;
      try { flipRef.current?.turnToPage(at); } catch {}
      setTimeout(() => (silentRef.current = false), 0);
      exactRef.current = at;
      const shown = flipRef.current?.getCurrentPageIndex?.() ?? at;
      currentRef.current = shown;
      setCurrent(shown);
      renderAround(shown);
    }
    setZoom(nextZoom);
  }

  const fullscreen = () => {
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.().then(() => screen.orientation?.lock?.("landscape").catch(() => {})).catch(() => {});
  };

  const pageLabel = (() => {
    if (!numPages) return "";
    if (zoom > 1) return `${zoomIndex + 1} de ${numPages}`;
    const a = current + 1;
    const b = spread && current > 0 && current + 2 <= numPages ? current + 2 : null;
    return b ? `${a}–${b} de ${numPages}` : `${a} de ${numPages}`;
  })();

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#2a2433] text-white select-none">
      {/* Barra superior */}
      <div className="rf-top flex items-center gap-2 px-3 py-2 bg-black/30 backdrop-blur">
        <button
          onClick={() => {
            // Vuelve a la página de Riftea desde la que se abrió el lector (?from=); si no, a Mis compras
            const from = new URLSearchParams(window.location.search).get("from") || "";
            // Solo destinos conocidos de Riftea (evita redirigir a otro sitio con /\ o //)
            const ok = /^\/(mis-compras|marketplace\/[A-Za-z0-9_-]+)$/.test(from);
            router.push(ok ? from : "/mis-compras");
          }}
          className="rounded-lg px-2.5 py-1.5 text-sm hover:bg-white/10"
          aria-label="Volver"
        >
          ←
        </button>
        <div className="min-w-0 flex-1 truncate text-sm font-semibold">{meta?.title || "Cargando…"}</div>
        {numPages > 0 && <div className="shrink-0 text-xs tabular-nums text-white/70">{pageLabel}</div>}
        {numPages > 0 && (
          <div className="flex shrink-0 items-center rounded-lg bg-white/10">
            <button
              onClick={() => changeZoom(-1)}
              disabled={zoom === 1}
              className="h-8 w-8 rounded-l-lg text-lg font-bold hover:bg-white/15 disabled:opacity-30"
              aria-label="Achicar"
              title="Achicar"
            >
              −
            </button>
            <span className="w-11 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
            <button
              onClick={() => changeZoom(1)}
              disabled={zoom === ZOOMS[ZOOMS.length - 1]}
              className="h-8 w-8 rounded-r-lg text-lg font-bold hover:bg-white/15 disabled:opacity-30"
              aria-label="Agrandar"
              title="Agrandar (para textos chicos)"
            >
              +
            </button>
          </div>
        )}
        {numPages > 0 && (
          <button
            onClick={() => setDrawIndex(zoom > 1 ? zoomIndex : exactRef.current)}
            className="shrink-0 rounded-lg bg-orange-500 hover:bg-orange-600 px-3 py-1.5 text-sm font-semibold"
            title="Dibujar y escribir sobre la hoja"
          >
            ✏️ <span className="sm:hidden">Hacer</span><span className="hidden sm:inline">Hacer la actividad</span>
          </button>
        )}
        <button onClick={fullscreen} className="rounded-lg px-2.5 py-1.5 text-sm hover:bg-white/10" title="Pantalla completa">
          ⛶
        </button>
      </div>

      {/* Libro */}
      <div ref={stageRef} className="rf-stage relative flex-1 min-h-0 m-2 sm:m-4 flex items-center justify-center">
        <div ref={hostRef} className="rf-host" style={zoom > 1 ? { visibility: "hidden" } : undefined} />
        {zoom > 1 && pdfRef.current && (
          <ZoomView doc={pdfRef.current} index={zoomIndex} zoom={zoom} userId={userId} productId={id} />
        )}
        {(loadingPdf || error) && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
            {error ? (
              <div className="max-w-sm">
                <p className="font-semibold">{error}</p>
                <Link href="/mis-compras" className="mt-3 inline-block underline text-white/80">Ir a Mis compras</Link>
              </div>
            ) : (
              <p className="text-white/70">Abriendo el libro…</p>
            )}
          </div>
        )}
      </div>

      {/* Controles: abajo en vertical; a los costados cuando la pantalla es baja (teléfono acostado) */}
      {numPages > 0 && (
        <div className="rf-controls flex items-center justify-center gap-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1">
          <button
            onClick={() => (zoom > 1 ? goZoomPage(zoomIndex - 1) : flipRef.current?.flipPrev())}
            disabled={zoom > 1 ? zoomIndex === 0 : current === 0}
            className="h-11 w-11 rounded-full bg-white/10 text-xl hover:bg-white/20 disabled:opacity-30"
            aria-label="Hoja anterior"
          >
            ‹
          </button>
          <span className="rf-hint text-xs text-white/60 text-center">
            {zoom > 1
              ? "Arrastrá para moverte · ‹ › para pasar de hoja"
              : spread
              ? "Deslizá o tocá las esquinas · + para agrandar"
              : "Deslizá para pasar · + para agrandar"}
          </span>
          <button
            onClick={() => (zoom > 1 ? goZoomPage(zoomIndex + 1) : flipRef.current?.flipNext())}
            disabled={zoom > 1 ? zoomIndex >= numPages - 1 : current >= numPages - 1}
            className="h-11 w-11 rounded-full bg-white/10 text-xl hover:bg-white/20 disabled:opacity-30"
            aria-label="Hoja siguiente"
          >
            ›
          </button>
        </div>
      )}

      {drawIndex !== null && pdfRef.current && (
        <DrawPage
          doc={pdfRef.current}
          userId={userId}
          productId={id}
          title={meta?.title}
          index={drawIndex}
          numPages={numPages}
          onIndex={(i) => setDrawIndex(Math.max(0, Math.min(numPages - 1, i)))}
          onClose={() => {
            const at = drawIndex;
            setDrawIndex(null);
            // Volver al libro en esa hoja y redibujar con lo hecho
            renderedRef.current = new Map();
            silentRef.current = true;
            try { flipRef.current?.turnToPage(at); } catch {}
            setTimeout(() => (silentRef.current = false), 0);
            exactRef.current = at;
            const shown = flipRef.current?.getCurrentPageIndex?.() ?? at;
            currentRef.current = shown;
            setCurrent(shown);
            renderAround(shown);
          }}
        />
      )}

      <style jsx global>{`
        .rf-page {
          background: #fffdf8;
          overflow: hidden;
        }
        .rf-page .pg-canvas {
          position: absolute;
          inset: 0;
        }
        .rf-page .pg-wait {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #9a8f80;
          font-size: 13px;
        }
        .rf-host .stf__parent {
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);
        }
        /* pliegue del medio del libro abierto */
        .rf-host .stf__item.--left::after,
        .rf-host .stf__item.--right::after {
          content: "";
          position: absolute;
          top: 0;
          bottom: 0;
          width: 28px;
          pointer-events: none;
        }
        .rf-host .stf__item.--left::after {
          right: 0;
          background: linear-gradient(to left, rgba(0, 0, 0, 0.14), transparent);
        }
        .rf-host .stf__item.--right::after {
          left: 0;
          background: linear-gradient(to right, rgba(0, 0, 0, 0.14), transparent);
        }
        /* teléfono acostado: barras mínimas y flechas a los costados */
        @media (max-height: 500px) {
          .rf-top {
            padding-top: 2px;
            padding-bottom: 2px;
          }
          .rf-stage {
            margin: 4px 56px;
          }
          .rf-controls {
            position: absolute;
            inset: 0;
            pointer-events: none;
            justify-content: space-between;
            padding: 0 6px;
          }
          .rf-controls button {
            pointer-events: auto;
          }
          .rf-hint {
            display: none;
          }
        }
      `}</style>
    </div>
  );
}

// Hoja con zoom: se dibuja grande (con lo que el chico haya hecho encima) dentro de un recuadro
// que se arrastra con el dedo o la rueda del mouse.
function ZoomView({ doc, index, zoom, userId, productId }) {
  const boxRef = useRef(null);
  const holderRef = useRef(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const box = boxRef.current;
      const holder = holderRef.current;
      if (!box || !holder) return;
      setLoading(true);
      const page = await doc.getPage(index + 1);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const cssW = Math.round(box.clientWidth * zoom);
      // Calidad: hasta 2× la densidad de pantalla, con tope para no agotar la memoria del celu
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxW = Math.min(cssW * dpr, 4096);
      const viewport = page.getViewport({ scale: pxW / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${Math.round((cssW * base.height) / base.width)}px`;
      canvas.style.display = "block";
      canvas.style.background = "#fffdf8";
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      const ink = await getDraft(drawKey(userId, productId, index));
      if (ink?.png instanceof Blob) {
        const bmp = await createImageBitmap(ink.png).catch(() => null);
        if (bmp) canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
      }
      if (cancelled) return;
      holder.replaceChildren(canvas);
      box.scrollTo({ top: 0, left: 0 });
      setLoading(false);
    })().catch(() => setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [doc, index, zoom, userId, productId]);

  return (
    <div
      ref={boxRef}
      className="absolute inset-0 overflow-auto overscroll-contain rounded-lg bg-black/20"
      style={{ touchAction: "pan-x pan-y", WebkitOverflowScrolling: "touch" }}
    >
      <div ref={holderRef} className="w-max" />
      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-white/70">
          Cargando hoja {index + 1}…
        </div>
      )}
    </div>
  );
}

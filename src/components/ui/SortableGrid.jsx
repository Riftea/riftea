"use client";
// Ordenar como las apps en Android: mantené apretado medio segundo, arrastrá y soltá.
// Mientras arrastrás, la tarjeta flota bajo el dedo y en la lista queda un hueco que se va corriendo:
// las demás se hacen a un lado y donde soltás, ahí queda. Cerca del borde de la pantalla, la página se
// desplaza sola. Funciona con dedo y con mouse; si deslizás sin mantener apretado, la página se mueve normal.
// items: [{ id, node }] · onReorder(idsNuevos) se llama al soltar si cambió el orden.
import { useEffect, useRef, useState } from "react";

const HOLD_MS = 500;
const MOVE_TOLERANCE = 10; // si el dedo se mueve más que esto antes del medio segundo, es scroll
const EDGE = 90; // px desde el borde de la pantalla donde empieza el desplazamiento automático

export default function SortableGrid({ items, onReorder, className = "", enabled = true, itemClassName = "" }) {
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  const [drag, setDrag] = useState(null); // { id, w, h, x, y } posición de la tarjeta flotante (fixed)
  const st = useRef({ timer: null, start: null, id: null, dragging: false, justDropped: false, before: "", grab: null, pointer: null, raf: null });
  const orderRef = useRef(order);
  orderRef.current = order;
  // Escuchas estables para la ventana (las funciones de abajo se recrean en cada render)
  const h = useRef({});
  const L = useRef(null);
  if (!L.current) L.current = { move: (e) => h.current.move(e), up: (e) => h.current.up(e) };

  // El orden lo manda el padre (ya ordenado con lo guardado); si cambia, se sigue ese
  const key = items.map((i) => i.id).join("|");
  useEffect(() => {
    if (!st.current.dragging) setOrder(items.map((i) => i.id));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mientras se arrastra con el dedo, que la página no se mueva por el gesto
  useEffect(() => {
    const s = st.current;
    const block = (e) => {
      if (s.dragging) e.preventDefault();
    };
    document.addEventListener("touchmove", block, { passive: false });
    return () => {
      document.removeEventListener("touchmove", block);
      cancelAnimationFrame(s.raf);
    };
  }, []);

  const clear = () => {
    clearTimeout(st.current.timer);
    st.current.timer = null;
  };

  // Mueve el hueco a la posición de la tarjeta que está bajo el dedo
  function updateSlot(px, py) {
    const s = st.current;
    const cur = orderRef.current;
    let target = -1;
    for (const id of cur) {
      if (id === s.id) continue;
      const r = document.querySelector(`[data-sort-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      if (r && px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
        target = cur.indexOf(id);
        break;
      }
    }
    if (target < 0) return;
    const from = cur.indexOf(s.id);
    if (from === target) return;
    const next = [...cur];
    next.splice(from, 1);
    next.splice(target, 0, s.id);
    orderRef.current = next;
    setOrder(next);
  }

  // Desplazamiento automático cerca de los bordes mientras se arrastra
  function autoScroll() {
    const s = st.current;
    if (!s.dragging) return;
    if (s.pointer) {
      const { y } = s.pointer;
      const h = window.innerHeight;
      const speed = y < EDGE ? -Math.ceil((EDGE - y) / 5) : y > h - EDGE ? Math.ceil((y - (h - EDGE)) / 5) : 0;
      if (speed) {
        window.scrollBy(0, speed);
        updateSlot(s.pointer.x, s.pointer.y);
      }
    }
    s.raf = requestAnimationFrame(autoScroll);
  }

  function onPointerDown(e, id) {
    if (!enabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    const el = e.currentTarget;
    const s = st.current;
    s.start = { x: e.clientX, y: e.clientY };
    s.id = id;
    clear();
    s.timer = setTimeout(() => {
      const r = el.getBoundingClientRect();
      s.dragging = true;
      s.before = orderRef.current.join("|");
      s.grab = { x: s.start.x - r.left, y: s.start.y - r.top }; // dónde agarró la tarjeta
      s.pointer = { ...s.start };
      // Mientras dura el arrastre, escuchamos el dedo en toda la ventana (la tarjeta cambia de lugar
      // en la lista y perdería los eventos)
      window.addEventListener("pointermove", L.current.move, { passive: false });
      window.addEventListener("pointerup", L.current.up);
      window.addEventListener("pointercancel", L.current.up);
      setDrag({ id, w: r.width, h: r.height, x: r.left, y: r.top });
      try {
        navigator.vibrate?.(30);
      } catch {}
      s.raf = requestAnimationFrame(autoScroll);
    }, HOLD_MS);
  }

  function onPointerMove(e) {
    const s = st.current;
    if (!s.start) return;
    if (!s.dragging) {
      if (Math.hypot(e.clientX - s.start.x, e.clientY - s.start.y) > MOVE_TOLERANCE) {
        clear();
        s.start = null;
      }
      return;
    }
    e.preventDefault();
    s.pointer = { x: e.clientX, y: e.clientY };
    setDrag((d) => (d ? { ...d, x: e.clientX - s.grab.x, y: e.clientY - s.grab.y } : d));
    updateSlot(e.clientX, e.clientY);
  }

  function onPointerUp() {
    const s = st.current;
    clear();
    window.removeEventListener("pointermove", L.current.move);
    window.removeEventListener("pointerup", L.current.up);
    window.removeEventListener("pointercancel", L.current.up);
    if (s.dragging) {
      s.dragging = false;
      cancelAnimationFrame(s.raf);
      s.justDropped = true; // que el "click" de soltar no abra la tarjeta
      setTimeout(() => (s.justDropped = false), 350);
      setDrag(null);
      if (orderRef.current.join("|") !== s.before) onReorder?.(orderRef.current);
    }
    s.start = null;
    s.pointer = null;
  }

  h.current.move = onPointerMove;
  h.current.up = onPointerUp;

  const byId = Object.fromEntries(items.map((i) => [i.id, i]));

  return (
    <>
      <div
        className={className}
        onPointerMove={(e) => !st.current.dragging && onPointerMove(e)}
        onPointerUp={() => !st.current.dragging && onPointerUp()}
        onPointerCancel={() => !st.current.dragging && onPointerUp()}
      >
        {order
          .filter((id) => byId[id])
          .map((id) => {
            const isGap = drag?.id === id;
            return (
              <div
                key={id}
                data-sort-id={id}
                onPointerDown={(e) => onPointerDown(e, id)}
                onContextMenu={(e) => enabled && e.preventDefault()}
                onClickCapture={(e) => {
                  if (st.current.justDropped || isGap) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                className={`${itemClassName} relative select-none [-webkit-touch-callout:none]`}
              >
                {isGap ? (
                  // El hueco donde va a caer la tarjeta
                  <div className="w-full rounded-2xl border-2 border-dashed border-orange-400/70 bg-orange-500/10" style={{ height: drag.h, boxSizing: "border-box", border: "2px dashed rgba(251,146,60,.75)", borderRadius: 16 }} />
                ) : (
                  byId[id].node
                )}
              </div>
            );
          })}
      </div>

      {/* La tarjeta que flota bajo el dedo */}
      {drag && byId[drag.id] && (
        <div
          className="pointer-events-none fixed z-[100]"
          style={{
            position: "fixed",
            pointerEvents: "none",
            zIndex: 100,
            left: drag.x,
            top: drag.y,
            width: drag.w,
            height: drag.h,
            transform: "scale(1.04) rotate(-1deg)",
            filter: "drop-shadow(0 20px 30px rgba(0,0,0,.35))",
          }}
        >
          <div className={`${itemClassName} h-full`}>{byId[drag.id].node}</div>
        </div>
      )}
    </>
  );
}

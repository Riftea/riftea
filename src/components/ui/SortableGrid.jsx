"use client";
// Ordenar como las apps en Android: mantené apretado medio segundo, arrastrá y soltá.
// Funciona con dedo y con mouse. Mientras no se arrastra, la página se desplaza normal.
// items: [{ id, node }] · onReorder(idsNuevos) se llama al soltar si cambió el orden.
import { useEffect, useRef, useState } from "react";

const HOLD_MS = 500;
const MOVE_TOLERANCE = 10; // si el dedo se mueve más que esto antes del medio segundo, es scroll

export default function SortableGrid({ items, onReorder, className = "", enabled = true, itemClassName = "" }) {
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  const [dragId, setDragId] = useState(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const st = useRef({ timer: null, start: null, id: null, dragging: false, moved: false, justDropped: false, before: "" });
  const orderRef = useRef(order);
  orderRef.current = order;

  // El orden lo manda el padre (ya ordenado con lo guardado); si cambia, se sigue ese
  const key = items.map((i) => i.id).join("|");
  useEffect(() => {
    if (!st.current.dragging) setOrder(items.map((i) => i.id));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mientras se arrastra con el dedo, que la página no se mueva
  useEffect(() => {
    const block = (e) => {
      if (st.current.dragging) e.preventDefault();
    };
    document.addEventListener("touchmove", block, { passive: false });
    return () => document.removeEventListener("touchmove", block);
  }, []);

  function clear() {
    clearTimeout(st.current.timer);
    st.current.timer = null;
  }

  function onPointerDown(e, id) {
    if (!enabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    const el = e.currentTarget;
    const pid = e.pointerId;
    st.current.start = { x: e.clientX, y: e.clientY };
    st.current.id = id;
    st.current.moved = false;
    clear();
    st.current.timer = setTimeout(() => {
      st.current.dragging = true;
      st.current.before = orderRef.current.join("|");
      try {
        el.setPointerCapture(pid); // que el arrastre siga aunque el dedo salga de la grilla
      } catch {}
      setDragId(id);
      setOffset({ x: 0, y: 0 });
      try {
        navigator.vibrate?.(30);
      } catch {}
    }, HOLD_MS);
  }

  function onPointerMove(e) {
    const s = st.current;
    if (!s.start) return;
    const dx = e.clientX - s.start.x;
    const dy = e.clientY - s.start.y;
    if (!s.dragging) {
      if (Math.hypot(dx, dy) > MOVE_TOLERANCE) {
        clear();
        s.start = null;
      }
      return;
    }
    e.preventDefault();
    s.moved = true;
    setOffset({ x: dx, y: dy });
    // ¿Sobre qué tarjeta está el dedo? Se reordena en vivo
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-sort-id]");
    const overId = el?.getAttribute("data-sort-id");
    if (overId && overId !== s.id) {
      const cur = orderRef.current;
      const from = cur.indexOf(s.id);
      const to = cur.indexOf(overId);
      if (from >= 0 && to >= 0) {
        const next = [...cur];
        next.splice(from, 1);
        next.splice(to, 0, s.id);
        // El elemento cambió de lugar: el desplazamiento se mide desde su posición nueva
        const before = document.querySelector(`[data-sort-id="${CSS.escape(s.id)}"]`)?.getBoundingClientRect();
        setOrder(next);
        requestAnimationFrame(() => {
          const after = document.querySelector(`[data-sort-id="${CSS.escape(s.id)}"]`)?.getBoundingClientRect();
          if (before && after) {
            s.start = { x: s.start.x + (after.left - before.left), y: s.start.y + (after.top - before.top) };
            setOffset({ x: e.clientX - s.start.x, y: e.clientY - s.start.y });
          }
        });
      }
    }
  }

  function onPointerUp() {
    const s = st.current;
    clear();
    if (s.dragging) {
      s.dragging = false;
      s.justDropped = true; // que el "click" de soltar no abra la tarjeta
      setTimeout(() => (s.justDropped = false), 350);
      setDragId(null);
      setOffset({ x: 0, y: 0 });
      if (orderRef.current.join("|") !== s.before) onReorder?.(orderRef.current);
    }
    s.start = null;
  }

  const byId = Object.fromEntries(items.map((i) => [i.id, i]));

  return (
    <div className={className} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      {order
        .filter((id) => byId[id])
        .map((id) => {
          const dragging = dragId === id;
          return (
            <div
              key={id}
              data-sort-id={id}
              onPointerDown={(e) => onPointerDown(e, id)}
              onContextMenu={(e) => enabled && e.preventDefault()}
              onClickCapture={(e) => {
                if (st.current.justDropped || dragging) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              className={`${itemClassName} select-none [-webkit-touch-callout:none] ${dragging ? "relative z-50" : ""}`}
              style={
                dragging
                  ? { transform: `translate(${offset.x}px, ${offset.y}px) scale(1.05)`, transition: "none", filter: "drop-shadow(0 18px 30px rgba(0,0,0,.3))", cursor: "grabbing" }
                  : { transition: "transform 150ms" }
              }
            >
              {byId[id].node}
            </div>
          );
        })}
    </div>
  );
}

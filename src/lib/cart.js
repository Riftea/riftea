"use client";
// Carrito compartido (marketplace, detalle de producto, barra inferior).
// Se guarda en el navegador y avisa a todas las partes de la página cuando cambia.
import { useEffect, useState } from "react";

const KEY = "cart";
const EVT = "riftea-cart";
const MAX_LINES = 10;
const MAX_QTY = 50;

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && x.id) : [];
  } catch {
    return [];
  }
}

function write(lines) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {}
  window.dispatchEvent(new Event(EVT));
}

export function addToCart(p, qty = 1) {
  const lines = read();
  const i = lines.findIndex((x) => x.id === p.id);
  if (i >= 0) lines[i] = { ...lines[i], quantity: Math.min(MAX_QTY, lines[i].quantity + qty) };
  else {
    if (lines.length >= MAX_LINES) return { ok: false, error: `Máximo ${MAX_LINES} productos distintos por compra.` };
    lines.push({ id: p.id, title: p.title, unitPrice: p.priceCents, quantity: Math.min(MAX_QTY, qty) });
  }
  write(lines);
  return { ok: true };
}

export function setQty(id, q) {
  const n = Math.max(0, Math.min(MAX_QTY, Number(q) || 0));
  const lines = read()
    .map((x) => (x.id === id ? { ...x, quantity: n } : x))
    .filter((x) => x.quantity > 0);
  write(lines);
}

export function clearCart() {
  write([]);
}

export function useCart() {
  const [lines, setLines] = useState([]);
  useEffect(() => {
    const sync = () => setLines(read());
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const totalCents = lines.reduce((s, x) => s + x.unitPrice * x.quantity, 0);
  return { lines, totalCents, count: lines.reduce((s, x) => s + x.quantity, 0) };
}

/**
 * Crea la compra y abre Mercado Pago en otra pestaña.
 * Riftea queda en esta pestaña esperando el pago (ver CartBar).
 */
export async function startCheckout(items, { email } = {}) {
  // Si el cobro está por transferencia: se crea el pedido y se va a la página con los datos para transferir
  const cfg = await fetch("/api/config/payments", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
  if (cfg?.method === "transfer") {
    const r = await fetch("/api/checkout/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: items.map((x) => ({ productId: x.id, quantity: x.quantity })) }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.purchaseId) throw new Error(d?.error || "No se pudo crear el pedido");
    window.location.href = `/pagar/${d.purchaseId}`;
    return { transfer: true };
  }
  const res = await fetch("/api/checkout/preference", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: items.map((x) => ({ productId: x.id, quantity: x.quantity })),
      buyer: { email: email || undefined },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.init_point) throw new Error(data?.error || "No se pudo iniciar el pago");
  const tab = window.open(data.init_point, "_blank");
  if (tab) {
    try {
      tab.opener = null;
    } catch {}
  } else {
    window.location.href = data.init_point; // bloqueador de pop-ups: misma pestaña
  }
  return data;
}

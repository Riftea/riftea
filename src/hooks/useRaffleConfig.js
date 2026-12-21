"use client";
// Lee precio del ticket y aporte al pozo desde el servidor (sin valores fijos en el cliente).
import { useEffect, useState } from "react";

let cache = null;

export default function useRaffleConfig() {
  const [config, setConfig] = useState(cache);

  useEffect(() => {
    if (cache) return;
    let alive = true;
    fetch("/api/config/raffles", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !alive) return;
        cache = data;
        setConfig(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return {
    ticketPrice: config?.ticketPrice ?? null,
    potContributionPerTicket: config?.potContributionPerTicket ?? null,
    boughtTicketPrice: config?.boughtTicketPrice ?? null, // precio de 1 ticket (5 chances) al comprar contenido
    boughtTicketPot: config?.boughtTicketPot ?? null, // de cada ticket regalado, cuánto va al pozo
    sellerSharePercent: config?.sellerSharePercent ?? null, // % de cada venta de contenido para el vendedor
    loaded: !!config,
  };
}

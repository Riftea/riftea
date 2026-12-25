"use client";
// Lleva a la página del atajo conservando ?ref= y demás (la tarjeta para WhatsApp ya quedó en el HTML)
import { useEffect } from "react";

export default function Go({ to }) {
  useEffect(() => {
    window.location.replace(to + window.location.search);
  }, [to]);
  return (
    <div className="grid min-h-[50vh] place-items-center text-sm text-muted">
      <a href={to} className="underline">
        Abriendo…
      </a>
    </div>
  );
}

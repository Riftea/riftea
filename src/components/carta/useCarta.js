"use client";
// ¿Este usuario tiene algo de Papá Noel? Una sola consulta compartida entre el menú y el aviso.
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

const UNTIL = Date.parse("2027-02-01T03:00:00Z"); // después de las fiestas no consulta más
const KEY = "rf_sin_carta";
const EMPTY_MS = 60_000; // si no tenía nada, vuelve a mirar al minuto
let shared = { id: null, at: 0, promise: null };

function fetchCarta(id, uid) {
  if (shared.id === id && Date.now() - shared.at < 3000) return shared.promise;
  shared = {
    id,
    at: Date.now(),
    promise: fetch("/api/me/carta", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => {
        try {
          if (j.carta) sessionStorage.removeItem(KEY);
          else sessionStorage.setItem(KEY, `${uid}|${Date.now()}`);
        } catch {}
        return j.carta || null;
      })
      .catch(() => null),
  };
  return shared.promise;
}

export default function useCarta() {
  const { data } = useSession();
  const uid = data?.user?.id || null;
  const path = usePathname();
  const [state, setState] = useState({ uid: null, carta: null });

  useEffect(() => {
    if (!uid || Date.now() > UNTIL) return;
    try {
      const [who, at] = (sessionStorage.getItem(KEY) || "").split("|");
      if (who === uid && Date.now() - Number(at) < EMPTY_MS) return;
    } catch {}
    let alive = true;
    fetchCarta(`${uid}${path}`, uid).then((carta) => alive && setState({ uid, carta }));
    return () => {
      alive = false;
    };
  }, [uid, path]);

  return uid && state.uid === uid ? state.carta : null;
}

"use client";
// Productos que el usuario ya compró (para mostrar "Ya lo tenés · Descargar")
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

export default function useOwnedProducts() {
  const { status } = useSession();
  const [owned, setOwned] = useState(() => new Set());
  useEffect(() => {
    if (status !== "authenticated") return;
    let alive = true;
    fetch("/api/me/owned", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && setOwned(new Set(j?.productIds || [])))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [status]);
  return owned;
}

"use client";
// /billetera → saldo, canje por tickets, transferencias y movimientos
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import WalletCard from "@/components/wallet/WalletCard";
import CartaBilletera from "@/components/carta/CartaBilletera";
import { formatARS } from "@/lib/commerce";

const LABEL = {
  REFERRAL: "Comisión por referido",
  SALE: "Venta de contenido",
  PRIZE: "Premio entregado (lo recaudado)",
  REDEEM_TICKET: "Canje por ticket",
  WITHDRAW: "Transferencia a tu cuenta",
};
const STATUS = {
  PENDING: "en proceso",
  APPROVED: "en proceso",
  PAID: "transferida",
  REJECTED: "rechazada (volvió el saldo)",
  REVERSED: "anulada por reembolso",
};

export default function BilleteraPage() {
  const { status } = useSession();
  const [moves, setMoves] = useState(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    const load = () =>
      fetch("/api/me/wallet", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => setMoves(j.moves || []))
        .catch(() => setMoves([]));
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [status]);

  if (status === "loading") return <div className="min-h-screen pt-24 text-center text-muted">Cargando…</div>;
  if (status !== "authenticated") {
    return (
      <div className="min-h-screen pt-24 text-center text-fg space-y-4">
        <p>Entrá para ver tu billetera.</p>
        <button onClick={() => signIn(undefined, { callbackUrl: "/billetera" })} className="px-5 py-2 rounded-xl bg-emerald-600 font-semibold">
          Entrar con Google
        </button>
      </div>
    );
  }

  const now = Date.now();
  return (
    <div className="min-h-screen bg-app app-glow pt-24 pb-16 text-fg">
      <div className="max-w-3xl mx-auto px-4 space-y-6">
        <div>
          <h1 className="text-3xl font-extrabold">Mi billetera</h1>
          <p className="text-sm text-muted">
            Lo que ganás por referidos, ventas de contenido y premios entregados. Canjealo por tickets al instante o transferilo a tu cuenta.
          </p>
        </div>

        <CartaBilletera />
        <WalletCard />

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Movimientos</h2>
          {moves && moves.length === 0 && (
            <p className="text-sm text-muted">
              Todavía no hay movimientos. Compartí tu <Link href="/referidos" className="underline">link de referido</Link> o{" "}
              <Link href="/ventas/publicar" className="underline">publicá contenido</Link>.
            </p>
          )}
          <div className="rounded-2xl ring-1 ring-line overflow-hidden divide-y divide-white/5">
            {(moves || []).map((m) => {
              const held = m.credit && m.availableAt && new Date(m.availableAt).getTime() > now && m.status === "DONE";
              const dead = ["REJECTED", "REVERSED"].includes(m.status);
              return (
                <div key={m.id} className={`flex flex-wrap items-center gap-3 bg-card px-4 py-3 text-sm ${dead ? "opacity-50" : ""}`}>
                  <span className="w-20 text-subtle">{new Date(m.createdAt).toLocaleDateString("es-AR")}</span>
                  <span className="flex-1 min-w-[10rem]">
                    {LABEL[m.kind] || m.kind}
                    {STATUS[m.status] && <span className="text-subtle"> · {STATUS[m.status]}</span>}
                    {held && (
                      <span className="ml-2 rounded-full bg-amber-400/15 text-amber-800 dark:text-amber-200 px-2 py-0.5 text-[11px]">
                        se libera el {new Date(m.availableAt).toLocaleDateString("es-AR")}
                      </span>
                    )}
                  </span>
                  <span className={`font-mono font-semibold ${m.credit ? "text-emerald-700 dark:text-emerald-300" : "text-fg"} ${dead ? "line-through" : ""}`}>
                    {m.credit ? "+" : "−"}
                    {formatARS(m.amountCents)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <p className="text-xs text-subtle">
          🔒 Seguridad: lo ganado se puede transferir a los 15 días (por posibles contracargos). Solo a una cuenta a tu nombre.
          Si cambiás tu CBU/CVU, las transferencias se pausan 72 h.
        </p>
      </div>
    </div>
  );
}

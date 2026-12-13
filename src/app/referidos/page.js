"use client";
// src/app/referidos/page.js — Mis referidos: link para compartir y lo ganado.

import WalletCard from "@/components/wallet/WalletCard";
import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";

const ars = (cents) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format((cents || 0) / 100);

export default function ReferidosPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  const qrRef = useRef(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/referrals", { cache: "no-store" })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => (ok ? setData(j) : setError(j?.error || "No se pudo cargar")))
      .catch(() => setError("No se pudo cargar"));
  }, []);

  const link = data ? `${origin}/?ref=${data.code}` : "";

  function downloadQR() {
    const canvas = qrRef.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `riftea-qr-${data.code}.png`;
    a.click();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
    <div className="px-4 sm:px-6 pt-24 pb-16 max-w-3xl mx-auto space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Mis referidos</h1>

      <WalletCard />

      {error && <div className="rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-3 text-red-700 dark:text-red-300">{error}</div>}
      {!data && !error && <div className="rounded-xl border border-line bg-card p-4">Cargando…</div>}

      {data && (
        <>
          <div className="rounded-xl border border-line bg-card p-4 space-y-3">
            <p className="text-fg">
              Compartí tu link. Por cada compra que entre por él ganás el <b>{data.percent}%</b>. Sirve para cualquier
              página de Riftea: agregá <code className="bg-hover px-1 rounded">?ref={data.code}</code> al final del link
              de tu sorteo.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input readOnly value={link} className="flex-1 border border-line rounded-lg px-3 py-2 font-mono text-sm bg-app text-fg" />
              <button
                onClick={copy}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700"
              >
                {copied ? "¡Copiado!" : "Copiar link"}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-card p-4 flex flex-col sm:flex-row items-center gap-4">
            <div ref={qrRef} className="bg-white p-3 rounded-lg border border-line">
              <QRCodeCanvas value={link} size={180} level="M" marginSize={2} />
            </div>
            <div className="space-y-2 text-center sm:text-left">
              <p className="text-fg">
                Tu QR lleva al mismo link. Ponelo en el local, en un flyer o en tus historias: cada compra que entre
                por ahí cuenta para vos.
              </p>
              <button
                onClick={downloadQR}
                className="px-4 py-2 rounded-lg border border-line font-medium hover:bg-hover"
              >
                Descargar QR
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-line bg-card p-4">
              <div className="text-sm text-muted">Compras con tu link</div>
              <div className="text-2xl font-semibold">{data.sales}</div>
            </div>
            <div className="rounded-xl border border-line bg-card p-4">
              <div className="text-sm text-muted">Ganado (a cobrar)</div>
              <div className="text-2xl font-semibold text-green-700 dark:text-green-300">{ars(data.earnedCents)}</div>
            </div>
            <div className="rounded-xl border border-line bg-card p-4">
              <div className="text-sm text-muted">Ya cobrado</div>
              <div className="text-2xl font-semibold">{ars(data.paidCents)}</div>
            </div>
          </div>

          {data.recent.length > 0 && (
            <div className="rounded-xl border border-line bg-card divide-y divide-line">
              {data.recent.map((r) => (
                <div key={r.id} className="p-3 flex justify-between text-sm">
                  <span>{new Date(r.createdAt).toLocaleDateString("es-AR")}</span>
                  <span className="font-medium">
                    {ars(r.referralAmount)} {r.referralStatus === "PAID" ? "· cobrado" : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
    </div>
  );
}

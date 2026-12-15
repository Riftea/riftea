"use client";
// Cómo se elige al ganador + comprobación del resultado en el navegador.
// Repite el mismo cálculo que el servidor (src/lib/draw-algorithm.js):
//  1. tickets ordenados por código
//  2. mezcla Fisher–Yates con HMAC-SHA256 (clave = azar público de drand)
//  3. el primero es el ganador
import { useState } from "react";

const DRAND_CHAIN_HASH = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
const DRAND_GENESIS_TIME = 1692803367;
const DRAND_PERIOD = 3;
const roundUrl = (r) => `https://api.drand.sh/${DRAND_CHAIN_HASH}/public/${r}`;
const timeOfRound = (r) => new Date((DRAND_GENESIS_TIME + (r - 1) * DRAND_PERIOD) * 1000);

function hexToBytes(hex) {
  const clean = String(hex || "").trim();
  if (!/^[0-9a-f]+$/i.test(clean) || clean.length % 2) throw new Error("Azar inválido");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function computeRankingBrowser({ raffleId, randomness, method, codes }) {
  const key = await crypto.subtle.importKey("raw", hexToBytes(randomness), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const enc = new TextEncoder();
  let counter = 0;
  const TWO48 = 2 ** 48;
  const rand = async (max) => {
    const LIMIT = TWO48 - (TWO48 % max);
    for (;;) {
      const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${method}|${raffleId}|${counter++}`)));
      let n = 0;
      for (let i = 0; i < 6; i++) n = n * 256 + h[i];
      if (n < LIMIT) return n % max;
    }
  };
  const list = [...codes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (let i = list.length - 1; i > 0; i--) {
    const j = await rand(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const fmt = (d) =>
  new Date(d).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default function RaffleVerify({ raffle, participants = [] }) {
  const [state, setState] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const round = Number(raffle?.drandRound) || null;
  const randomness = raffle?.drandRandomness || null;
  const method = raffle?.drawMethod || "drand-quicknet-v1";
  const cap = Number(raffle?.maxParticipants) || null;
  const codes = participants.map((p) => p?.ticket?.code || p?.ticketCode).filter(Boolean);
  const winner = participants.find((p) => p?.isWinner);
  const winnerCode = winner?.ticket?.code || winner?.ticketCode || null;

  async function verify() {
    setBusy(true);
    setState(null);
    try {
      if (!codes.length) throw new Error("No hay tickets para comprobar.");
      const ranking = await computeRankingBrowser({ raffleId: raffle.id, randomness, method, codes });
      if (!winnerCode) setState({ ok: true, text: `El cálculo da como ganador al ticket ${ranking[0]}.` });
      else if (ranking[0] === winnerCode)
        setState({ ok: true, text: `Coincide: con el azar de la ronda #${round} y los ${codes.length} tickets, el ganador es el ticket ${winnerCode}.` });
      else setState({ ok: false, text: `No coincide: el cálculo da ${ranking[0]} y el ganador publicado es ${winnerCode}. Escribinos desde Soporte.` });
    } catch (e) {
      setState({ ok: false, text: e?.message || "No se pudo comprobar en este navegador." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-card rounded-2xl p-5 ring-1 ring-line">
      <h3 className="text-fg font-bold">🎲 Cómo se elige al ganador</h3>
      <ol className="mt-3 grid gap-3 sm:grid-cols-3 text-sm">
        <li className="rounded-xl bg-hover/60 p-3">
          <b className="text-fg">1. Cupo exacto</b>
          <p className="text-muted mt-0.5">
            {cap ? `Hay ${cap} tickets en total, ni uno más.` : "El cupo es fijo."} Cuando se completa, la lista se congela.
          </p>
        </li>
        <li className="rounded-xl bg-hover/60 p-3">
          <b className="text-fg">2. Azar público</b>
          <p className="text-muted mt-0.5">
            Se fija una ronda futura de <a href="https://drand.love" target="_blank" rel="noreferrer" className="underline hover:text-fg">drand</a>: un azar que nadie conoce de antemano, ni Riftea.
          </p>
        </li>
        <li className="rounded-xl bg-hover/60 p-3">
          <b className="text-fg">3. Cualquiera lo comprueba</b>
          <p className="text-muted mt-0.5">Con ese azar y la lista de tickets, el cálculo da siempre el mismo ganador.</p>
        </li>
      </ol>

      {round && (
        <div className="mt-4 rounded-xl ring-1 ring-line p-3 text-sm space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-muted">Ronda de drand:</span>
            <b className="text-fg tabular-nums">#{round}</b>
            <span className="text-muted">· {randomness ? "publicada" : "se publica"} el {fmt(timeOfRound(round))}</span>
            <a href={roundUrl(round)} target="_blank" rel="noreferrer" className="font-semibold text-violet-700 dark:text-violet-300 hover:underline">
              Ver en drand ↗
            </a>
          </div>
          {randomness && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted">Azar:</span>
              <code className="text-xs text-fg break-all">{randomness.slice(0, 16)}…{randomness.slice(-8)}</code>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(randomness);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {}
                }}
                className="text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline"
              >
                {copied ? "¡Copiado!" : "Copiar"}
              </button>
            </div>
          )}
        </div>
      )}

      {randomness && codes.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={verify}
            disabled={busy}
            className="rounded-xl px-4 py-2.5 text-sm font-bold bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-50"
          >
            {busy ? "Calculando…" : "✓ Comprobar el resultado acá"}
          </button>
          {state && (
            <p className={`mt-2 text-sm ${state.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
              {state.ok ? "✓ " : "✗ "}
              {state.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

"use client";
// src/app/premios/page.js
// Mis premios: los que gané (reclamar y ver la palabra clave)
// y los que tengo que entregar como organizador (cargar la palabra y liberar el cobro).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

function fmtDate(d) {
  try {
    return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(d));
  } catch {
    return "—";
  }
}

function daysLeft(d) {
  const ms = new Date(d).getTime() - Date.now();
  if (ms <= 0) return "vencido";
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  return days > 0 ? `${days} días y ${hours} h` : `${hours} h`;
}

const STATUS_LABEL = {
  OFFERED: { text: "Pendiente de reclamar", cls: "bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200" },
  CLAIMED: { text: "Reclamado · pendiente de entrega", cls: "bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200" },
  DELIVERED: { text: "Entregado", cls: "bg-green-100 dark:bg-green-500/15 text-green-800 dark:text-green-200" },
  EXPIRED: { text: "Vencido (pasó al suplente)", cls: "bg-black/10 dark:bg-white/10 text-fg" },
};

function StatusBadge({ status }) {
  const s = STATUS_LABEL[status] || { text: status, cls: "bg-hover text-fg" };
  return <span className={`text-xs px-2 py-1 rounded-full font-medium ${s.cls}`}>{s.text}</span>;
}

function PrizeTitle({ claim }) {
  return (
    <div className="space-y-1">
      <Link href={`/sorteo/${claim.raffle.id}`} className="font-semibold hover:underline">
        {claim.raffle.prizeTitle || claim.raffle.title}
      </Link>
      <div className="text-sm text-muted">Sorteo: {claim.raffle.title}</div>
    </div>
  );
}

function WhatsAppButton({ href, missingText }) {
  if (!href) return missingText ? <p className="text-xs text-muted">{missingText}</p> : null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#128C7E] text-white font-semibold hover:bg-[#0f7a6e]"
    >
      💬 Hablar por WhatsApp
    </a>
  );
}

export default function PremiosPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({ asWinner: [], asOrganizer: [], claimDays: 20, isAdmin: false, locked: [] });
  const [busy, setBusy] = useState({});
  const [inputs, setInputs] = useState({});
  const [messages, setMessages] = useState({});

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch("/api/prizes", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || "No se pudieron cargar tus premios");
      setData({
        asWinner: json.asWinner || [],
        asOrganizer: json.asOrganizer || [],
        claimDays: json.claimDays || 20,
        isAdmin: !!json.isAdmin,
        locked: json.locked || [],
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function claim(id) {
    setBusy((b) => ({ ...b, [id]: true }));
    setMessages((m) => ({ ...m, [id]: null }));
    try {
      const res = await fetch(`/api/prizes/${id}/claim`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.message || "No se pudo reclamar");
      await load();
    } catch (e) {
      setMessages((m) => ({ ...m, [id]: { type: "error", text: e.message } }));
    } finally {
      setBusy((b) => ({ ...b, [id]: false }));
    }
  }

  async function deliver(id) {
    setBusy((b) => ({ ...b, [id]: true }));
    setMessages((m) => ({ ...m, [id]: null }));
    try {
      const res = await fetch(`/api/prizes/${id}/deliver`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword: inputs[id] || "" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const extra = Number.isFinite(json?.attemptsLeft) && json.error === "WRONG_KEYWORD"
          ? ` Te quedan ${json.attemptsLeft} intentos.`
          : "";
        throw new Error((json?.message || "No se pudo confirmar") + extra);
      }
      setMessages((m) => ({ ...m, [id]: { type: "ok", text: "¡Entrega confirmada! Lo recaudado quedó liberado." } }));
      setInputs((i) => ({ ...i, [id]: "" }));
      await load();
    } catch (e) {
      setMessages((m) => ({ ...m, [id]: { type: "error", text: e.message } }));
      await load();
    } finally {
      setBusy((b) => ({ ...b, [id]: false }));
    }
  }

  async function unlock(id) {
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      const res = await fetch(`/api/prizes/${id}/unlock`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.message || "No se pudo desbloquear");
      await load();
    } catch (e) {
      setMessages((m) => ({ ...m, [id]: { type: "error", text: e.message } }));
    } finally {
      setBusy((b) => ({ ...b, [id]: false }));
    }
  }

  const Msg = ({ id }) =>
    messages[id] ? (
      <div className={`text-sm rounded-lg p-2 ${messages[id].type === "ok" ? "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300" : "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300"}`}>
        {messages[id].text}
      </div>
    ) : null;

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
    <div className="px-4 sm:px-6 pt-24 pb-16 max-w-3xl mx-auto space-y-8">
      <h1 className="text-3xl font-bold tracking-tight">Mis premios</h1>
      <p className="text-sm text-muted">
        Para coordinar entregas por WhatsApp, cargá tu número en <Link href="/perfil" className="underline">Mi Perfil</Link>.
        Solo se comparte con la otra parte después de que el ganador reclama el premio.
      </p>

      {loading && <div className="rounded-xl border border-line bg-card p-4">Cargando…</div>}
      {error && <div className="rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-3 text-red-700 dark:text-red-300">{error}</div>}

      {!loading && !error && (
        <>
          {/* ===== Solo admin: entregas bloqueadas ===== */}
          {data.isAdmin && data.locked.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">🔒 Entregas bloqueadas (admin)</h2>
              {data.locked.map((c) => (
                <div key={c.id} className="rounded-lg border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 space-y-2">
                  <div className="font-medium">{c.raffleTitle}</div>
                  <p className="text-sm text-fg">
                    {c.keywordAttempts} intentos fallidos de palabra clave. Verificá con el ganador y el organizador antes de desbloquear.
                  </p>
                  <button
                    onClick={() => unlock(c.id)}
                    disabled={busy[c.id]}
                    className="px-4 py-2 rounded-lg bg-amber-600 text-white font-medium hover:bg-amber-700 disabled:opacity-50"
                  >
                    {busy[c.id] ? "Desbloqueando…" : "Desbloquear intentos"}
                  </button>
                  <Msg id={c.id} />
                </div>
              ))}
            </section>
          )}

          {/* ===== Premios ganados ===== */}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Premios que ganaste</h2>
            {data.asWinner.length === 0 ? (
              <div className="rounded-xl border border-line bg-card p-4 text-muted">Todavía no ganaste ningún sorteo. ¡Suerte!</div>
            ) : (
              data.asWinner.map((c) => (
                <div key={c.id} className="rounded-xl border border-line bg-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <PrizeTitle claim={c} />
                    <StatusBadge status={c.status} />
                  </div>

                  {c.status === "OFFERED" && (
                    <div className="space-y-2">
                      <p className="text-sm text-fg">
                        Tenés <b>{daysLeft(c.claimDeadline)}</b> para reclamarlo (hasta el {fmtDate(c.claimDeadline)}). Si no lo
                        reclamás, pasa al siguiente de la lista.
                      </p>
                      <button
                        onClick={() => claim(c.id)}
                        disabled={busy[c.id]}
                        className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {busy[c.id] ? "Reclamando…" : "Reclamar premio"}
                      </button>
                    </div>
                  )}

                  {c.status === "CLAIMED" && (
                    <WhatsAppButton
                      href={c.contactWhatsapp}
                      missingText="El organizador todavía no cargó su WhatsApp. Te va a contactar por la plataforma."
                    />
                  )}

                  {c.status === "CLAIMED" && c.keyword && (
                    <div className="rounded-lg bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 p-3 space-y-1">
                      <div className="text-sm text-indigo-900 dark:text-indigo-100">Tu palabra clave:</div>
                      <div className="text-2xl font-mono font-bold tracking-wide text-indigo-700 dark:text-indigo-300">{c.keyword}</div>
                      <p className="text-sm text-indigo-900 dark:text-indigo-100">
                        Decísela al organizador <b>solo cuando tengas el premio en la mano</b>. Con esta palabra se confirma
                        la entrega.
                      </p>
                    </div>
                  )}

                  {c.status === "DELIVERED" && (
                    <p className="text-sm text-green-700 dark:text-green-300">Entregado el {fmtDate(c.deliveredAt)}. ¡Disfrutalo!</p>
                  )}
                  {c.status === "EXPIRED" && (
                    <p className="text-sm text-muted">El plazo venció el {fmtDate(c.claimDeadline)}.</p>
                  )}
                  <Msg id={c.id} />
                </div>
              ))
            )}
          </section>

          {/* ===== Premios a entregar (organizador) ===== */}
          {data.asOrganizer.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Premios que tenés que entregar</h2>
              {data.asOrganizer.map((c) => (
                <div key={c.id} className="rounded-xl border border-line bg-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <PrizeTitle claim={c} />
                    <StatusBadge status={c.status} />
                  </div>

                  {c.status === "OFFERED" && (
                    <p className="text-sm text-fg">
                      Esperando que el ganador lo reclame (vence el {fmtDate(c.claimDeadline)}). Si no lo reclama, pasa
                      automáticamente al suplente.
                    </p>
                  )}

                  {c.status === "CLAIMED" && (
                    <div className="space-y-2">
                      <p className="text-sm text-fg">
                        El ganador lo reclamó. Al entregarle el premio, pedile su <b>palabra clave</b> y cargala acá. Así
                        se confirma la entrega y se libera lo recaudado.
                      </p>
                      <WhatsAppButton
                        href={c.contactWhatsapp}
                        missingText="El ganador no cargó su WhatsApp. Escribile desde las notificaciones o esperá que te contacte."
                      />
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={inputs[c.id] || ""}
                          onChange={(e) => setInputs((i) => ({ ...i, [c.id]: e.target.value }))}
                          placeholder="ej. faro-mate-47"
                          autoComplete="off"
                          className="flex-1 border border-line rounded-lg px-3 py-2 bg-card text-fg placeholder:text-subtle"
                          disabled={c.attemptsLeft <= 0}
                        />
                        <button
                          onClick={() => deliver(c.id)}
                          disabled={busy[c.id] || c.attemptsLeft <= 0}
                          className="px-4 py-2 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700 disabled:opacity-50"
                        >
                          {busy[c.id] ? "Verificando…" : "Confirmar entrega"}
                        </button>
                      </div>
                      <div className="text-xs text-muted">
                        {c.attemptsLeft > 0
                          ? `Intentos disponibles: ${c.attemptsLeft}`
                          : "Bloqueado por intentos fallidos. Escribinos desde Ayuda."}
                      </div>
                    </div>
                  )}

                  {c.status === "DELIVERED" && (
                    <p className="text-sm text-green-700 dark:text-green-300">
                      Entregado el {fmtDate(c.deliveredAt)}. Cobro {c.raffle.payoutStatus === "RELEASED" ? "liberado" : "pendiente"}.
                    </p>
                  )}
                  <Msg id={c.id} />
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
    </div>
  );
}

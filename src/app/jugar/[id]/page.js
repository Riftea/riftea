"use client";
// Jugar un juego comprado dentro de Riftea.
// El juego corre en un iframe con sandbox="allow-scripts" (sin allow-same-origin):
// no puede leer la sesión, las cookies ni nada de Riftea, ni abrir ventanas o cambiar de página.
// Guardado: el juego manda parent.postMessage({ game, ...números }) y acá se guarda por usuario;
// al abrir, si el juego trae el marcador /*RESTORE*/, se le pasa lo guardado con restore({...}).
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import RateBox from "@/components/products/RateBox";
import { saveOfflineGame } from "@/lib/offline-games";

// Solo números (nada de texto ni código), máximo 20 datos
function cleanSave(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (k === "game") continue;
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,30}$/.test(k) || typeof v !== "number" || !Number.isFinite(v)) continue;
    out[k] = v;
    if (++n >= 20) break;
  }
  return n ? out : null;
}

// Se agrega al principio de cada juego: cuando la persona cambia de app o bloquea el celu, el juego
// queda en silencio (pausa todos los AudioContext y los <audio>/<video>) y al volver sigue sonando.
// Funciona con cualquier juego, sin que el creador tenga que programarlo.
const AUDIO_GUARD = `<script>(function(){
var ctxs=[],paused=[],AC=window.AudioContext||window.webkitAudioContext;
if(AC){var W=function(){var c=new (Function.prototype.bind.apply(AC,[null].concat([].slice.call(arguments))))();ctxs.push(c);return c};
W.prototype=AC.prototype;try{Object.setPrototypeOf(W,AC)}catch(e){}
window.AudioContext=W;if(window.webkitAudioContext)window.webkitAudioContext=W;}
var media=[],play=HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play=function(){if(media.indexOf(this)<0)media.push(this);if(document.hidden)return Promise.resolve();return play.apply(this,arguments)};
function hide(){ctxs.forEach(function(c){if(c.state==="running"){c.__rf=1;c.suspend()}});
paused=media.concat([].slice.call(document.querySelectorAll("audio,video"))).filter(function(m){return !m.paused});
paused.forEach(function(m){m.pause()})}
function show(){ctxs.forEach(function(c){if(c.__rf){c.__rf=0;c.resume()}});paused.forEach(function(m){play.call(m).catch(function(){})});paused=[]}
document.addEventListener("visibilitychange",function(){document.hidden?hide():show()});
window.addEventListener("pagehide",hide);
window.addEventListener("message",function(e){var d=e.data;if(d&&d.riftea==="pause")hide();if(d&&d.riftea==="resume")show()});
})();<\/script>`;

export default function JugarPage() {
  return (
    <Suspense fallback={null}>
      <Jugar />
    </Suspense>
  );
}

function Jugar() {
  const { id } = useParams();
  const sp = useSearchParams();
  const back = sp.get("from") || "/mis-compras";
  // Invitación a un duelo online: ?duel=ABC123 (deja abrir el juego aunque no lo hayas comprado)
  const duelCode = String(sp.get("duel") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  const safeBack = back.startsWith("/") && !back.startsWith("//") ? back : "/mis-compras";
  const { data: session, status } = useSession();
  const router = useRouter();
  // Invitado sin cuenta: si el link es de una sala para invitados, juega directo. "login" = esa sala pide cuenta.
  const [needLogin, setNeedLogin] = useState(false);
  const asGuest = status === "unauthenticated" && duelCode.length === 4 && !needLogin;
  // Sin sesión: a la ficha del juego (ahí puede comprarlo o iniciar sesión)
  useEffect(() => {
    // Muestra "Iniciá sesión para jugar"; si venía con un duelo, después de entrar vuelve a la partida
    if (status === "unauthenticated" && !asGuest) {
      const next = duelCode.length === 4 ? `&next=${encodeURIComponent(`/jugar/${id}?duel=${duelCode}`)}` : "";
      router.replace(`/marketplace/${id}?login=1${next}`);
    }
  }, [status, id, router, duelCode, asGuest]);
  const userId = session?.user?.id || null;
  const frameRef = useRef(null);
  const wrapRef = useRef(null);
  const [game, setGame] = useState(null); // { title, html, guest }
  const [packToast, setPackToast] = useState(false); // "🎁 Ganaste un sobre"
  const [err, setErr] = useState("");
  const [played, setPlayed] = useState(false); // ya jugó: habilita calificar
  const [rateOpen, setRateOpen] = useState(false);
  const [offOpen, setOffOpen] = useState(false);
  const [offSaved, setOffSaved] = useState(null); // null = guardando, true/false
  // Al abrir el juego con internet queda guardado en el celu para jugarlo sin conexión
  useEffect(() => {
    if (!game || !userId || game.guest) return; // al invitado no le queda copia
    saveOfflineGame({ userId, productId: id, title: game.title, html: game.html }).then(setOffSaved);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, [game, userId, id]);
  const [rateKey, setRateKey] = useState(0);
  const playedRef = useRef(false);
  const markPlayed = () => {
    if (playedRef.current || !userId) return;
    playedRef.current = true;
    fetch(`/api/products/${id}/engagement`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "PLAYED" }),
    })
      .then((r) => {
        if (r.ok) {
          setPlayed(true);
          setRateKey((k) => k + 1);
        }
      })
      .catch(() => {});
  };
  // Cuenta como jugado al pasar un nivel (el juego guarda) o tras 2 minutos jugando
  useEffect(() => {
    if (!game) return;
    const t = setTimeout(markPlayed, 120000);
    return () => clearTimeout(t);
  }, [game]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveKey = userId ? `juego:${userId}:${id}` : asGuest ? `juego:invitado:${id}` : null;

  useEffect(() => {
    if (status !== "authenticated" && !asGuest) return;
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/play/${id}${duelCode.length === 4 ? `?duel=${duelCode}` : ""}`, { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        if (asGuest && r.status === 401) return alive ? setNeedLogin(true) : undefined; // esta sala pide cuenta
        if (r.status === 401 || r.status === 403) {
          router.replace(`/marketplace/${id}`); // no lo tiene: a la ficha para comprarlo
          return;
        }
        if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo abrir el juego");
        let html = j.html;
        if (!html && j.url) {
          // juego grande: se baja directo del almacenamiento con el enlace firmado
          const f = await fetch(j.url, { cache: "no-store" });
          if (!f.ok) throw new Error("No se pudo abrir el juego");
          html = await f.text();
        }
        if (alive) setGame({ title: j.title, html, guest: !!j.duelGuest });
      } catch (e) {
        if (alive) setErr(e.message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, status, router, duelCode, asGuest]);

  // Guardar lo que manda el juego
  useEffect(() => {
    if (!saveKey) return;
    const onMsg = (e) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      const data = cleanSave(e.data);
      if (!data) return;
      markPlayed();
      try {
        localStorage.setItem(saveKey, JSON.stringify(data));
      } catch {}
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [saveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Duelo online: el juego no puede usar la sesión (está aislado), así que le pide a esta página
  // que hable con Riftea. Mensajes: { riftea: "duel", rid, op: create|join|mine|get|pick|shot|step|cancel|look|rematch, ... }
  // Respuesta: { riftea: "duelr", rid, ...json }
  useEffect(() => {
    if (!game) return;
    const onDuel = async (e) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      const d = e.data;
      if (!d || d.riftea !== "duel" || typeof d.op !== "string") return;
      const reply = (j) => frameRef.current?.contentWindow?.postMessage({ riftea: "duelr", rid: d.rid, ...j }, "*");
      const mid = String(d.id || "").replace(/[^a-z0-9]/gi, "");
      if (d.op === "ping") return reply({ ok: true, invite: duelCode.length === 4 ? duelCode : null, games: ["penales", "ppt", "pio"], avisos: true });
      if (d.op === "invite") return reply({ ok: true, code: duelCode.length === 4 ? duelCode : null });
      if (d.op === "share") {
        const text = String(d.text || "").slice(0, 300);
        // Con el código en el link, el amigo entra directo a la partida (aunque no tenga el juego)
        const sc = String(d.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
        const link = `${window.location.origin}/jugar/${id}${sc.length === 4 ? `?duel=${sc}` : ""}`;
        // El juego puede pedir ir directo a WhatsApp; si el navegador lo bloquea, sigue con el menú de compartir
        if (d.via === "whatsapp") {
          const w = window.open(`https://wa.me/?text=${encodeURIComponent(text + " " + link)}`, "_blank");
          if (w) {
            w.opener = null;
            return reply({ ok: true });
          }
        }
        try {
          // via: "wa" = directo a WhatsApp; si no, el menú de compartir del celu
          if (navigator.share && d.via !== "wa") await navigator.share({ text, url: link });
          else window.open(`https://wa.me/?text=${encodeURIComponent(text + " " + link)}`, "_blank", "noopener");
          return reply({ ok: true });
        } catch {
          try { await navigator.clipboard.writeText(text + " " + link); return reply({ ok: true, copied: true }); } catch {}
          return reply({ ok: false });
        }
      }
      let url = "/api/duel";
      let init = { method: "POST", headers: { "Content-Type": "application/json" } };
      if (d.op === "create") init.body = JSON.stringify({ action: "create", productId: id, game: ["ppt", "pio"].includes(d.game) ? d.game : undefined, guests: d.guests === true });
      else if (d.op === "join") init.body = JSON.stringify({ action: "join", code: String(d.code || "") });
      else if (d.op === "mine") init.body = JSON.stringify({ action: "mine", productId: id });
      // Juegos que van directo entre los celus: avisan que esperan al rival ("turno") o cómo terminó ("fin")
      else if (d.op === "aviso") init.body = JSON.stringify({ action: "aviso", productId: id, code: String(d.code || ""), tipo: String(d.tipo || ""), gano: d.gano === true, n: +d.n || 1 });
      else if (!mid) return reply({ ok: false, error: "Falta la partida" });
      else if (d.op === "get") { url = `/api/duel/${mid}${d.since ? `?since=${Math.floor(+d.since) || 0}` : ""}`; init = { cache: "no-store" }; }
      else if (d.op === "pick") { url = `/api/duel/${mid}`; init.body = JSON.stringify({ action: "pick", zone: Number(d.zone) }); }
      else if (d.op === "shot") { url = `/api/duel/${mid}`; init.body = JSON.stringify({ action: "shot", x: +d.x, y: +d.y, c: +d.c, b: +d.b, v: +d.v }); }
      else if (d.op === "step") { url = `/api/duel/${mid}`; init.body = JSON.stringify({ action: "step", since: +d.since || 0, moves: (Array.isArray(d.moves) ? d.moves : []).slice(0, 60).map((m) => [+m?.[0], +m?.[1], +m?.[2]]) }); }
      else if (d.op === "cancel") { url = `/api/duel/${mid}`; init.body = JSON.stringify({ action: "cancel" }); }
      else if (d.op === "look") { url = `/api/duel/${mid}`; init.body = JSON.stringify({ action: "look", k: +d.k, s: +d.s, u: +d.u, n: String(d.n || "") }); }
      else if (d.op === "rematch") { url = `/api/duel/${mid}`; init.body = JSON.stringify({ action: "rematch" }); }
      else return reply({ ok: false, error: "Acción desconocida" });
      try {
        const r = await fetch(url, init);
        reply(await r.json().catch(() => ({ ok: false, error: "Sin respuesta" })));
      } catch {
        reply({ ok: false, error: "Sin conexión" });
      }
    };
    window.addEventListener("message", onDuel);
    return () => window.removeEventListener("message", onDuel);
  }, [game, id, duelCode]);

  // Sobres de figuritas: el juego avisa que la persona ganó → { riftea: "reward" }.
  // Riftea decide si da el sobre (máximo 1 por juego por día) y le contesta { riftea: "rewardr", granted }.
  useEffect(() => {
    if (!game) return;
    let busy = false;
    const onReward = async (e) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      if (e.data?.riftea !== "reward" || busy) return;
      busy = true;
      try {
        const r = await fetch("/api/stickers/reward", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: id, code: duelCode.length === 4 ? duelCode : undefined }) });
        const j = await r.json().catch(() => ({}));
        frameRef.current?.contentWindow?.postMessage({ riftea: "rewardr", granted: !!j.granted, reason: j.reason || null }, "*");
        if (j.granted) setPackToast(true);
      } catch {}
      busy = false;
    };
    window.addEventListener("message", onReward);
    return () => window.removeEventListener("message", onReward);
  }, [game, id, duelCode]);

  // Entró con el link de una sala: se le avisa al anfitrión (Riftea lo manda una sola vez por persona)
  useEffect(() => {
    if (!game || duelCode.length !== 4) return;
    fetch("/api/duel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "enter", productId: id, code: duelCode }) }).catch(() => {});
  }, [game, id, duelCode]);

  // Sensor de movimiento: además de habilitarlo en el iframe (allow=...), se reenvían los datos al juego
  // por mensaje, por si el navegador no los entrega adentro del recuadro.
  // El juego puede escuchar: message → data.riftea === "orientation" {alpha,beta,gamma} | "motion" {x,y,z}
  useEffect(() => {
    if (!game) return;
    const send = (msg) => frameRef.current?.contentWindow?.postMessage(msg, "*");
    const num = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
    let last = 0;
    const onOri = (e) => send({ riftea: "orientation", alpha: num(e.alpha), beta: num(e.beta), gamma: num(e.gamma) });
    const onMot = (e) => {
      const now = performance.now();
      if (now - last < 30) return;
      last = now;
      const a = e.accelerationIncludingGravity || {};
      send({ riftea: "motion", x: num(a.x), y: num(a.y), z: num(a.z) });
    };
    window.addEventListener("deviceorientation", onOri);
    window.addEventListener("devicemotion", onMot);
    return () => {
      window.removeEventListener("deviceorientation", onOri);
      window.removeEventListener("devicemotion", onMot);
    };
  }, [game]);

  // Código del juego con lo guardado inyectado (solo números, así que es seguro)
  const srcDoc = useMemo(() => {
    if (!game) return "";
    // El guardián va dentro del <head> (antes del DOCTYPE pondría la página en "modo raro" y cambia el diseño)
    let html = game.html;
    // El juego puede leer window.RIFTEA_DUEL_CODE para unirse solo a la partida a la que lo invitaron
    const inject = AUDIO_GUARD + (duelCode.length === 4 ? `<script>window.RIFTEA_DUEL_CODE=${JSON.stringify(duelCode)};<\/script>` : "");
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + inject);
    else if (/<!doctype[^>]*>/i.test(html)) html = html.replace(/<!doctype[^>]*>/i, (m) => m + inject);
    else html = inject + html;
    if (saveKey && html.includes("/*RESTORE*/")) {
      let saved = null;
      try {
        saved = cleanSave(JSON.parse(localStorage.getItem(saveKey) || "null"));
      } catch {}
      if (saved) html = html.replace("/*RESTORE*/", `try{restore(${JSON.stringify(saved)})}catch(e){}`);
    }
    return html;
  }, [game, saveKey, duelCode]);

  // Respaldo: también le avisamos al juego cuando la app pasa a segundo plano
  useEffect(() => {
    const send = () => frameRef.current?.contentWindow?.postMessage({ riftea: document.hidden ? "pause" : "resume" }, "*");
    document.addEventListener("visibilitychange", send);
    return () => document.removeEventListener("visibilitychange", send);
  }, []);

  const fullscreen = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
  };

  const download = () => {
    if (!game) return;
    const name = `${(game.title || "juego").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "juego"}.html`;
    const url = URL.createObjectURL(new Blob([game.html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  if (status === "unauthenticated" && !asGuest) {
    return (
      <div className="min-h-screen bg-app pt-28 px-4 text-center text-fg">
        <p className="mb-4">Iniciá sesión para jugar.</p>
        <button onClick={() => signIn()} className="rounded-xl bg-orange-500 px-5 py-3 font-bold text-white">Iniciar sesión</button>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="fixed inset-0 z-[60] flex flex-col bg-[#141739] text-white">
      {packToast && (
        <div className="absolute left-1/2 top-14 z-10 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-amber-400 px-4 py-2 text-sm font-bold text-zinc-900 shadow-xl">
          🎁 ¡Ganaste un sobre de figuritas!
          <Link href="/sobres" className="rounded-lg bg-zinc-900 px-3 py-1 text-white">Abrir</Link>
          <button onClick={() => setPackToast(false)} aria-label="Cerrar">✕</button>
        </div>
      )}
      <div className="flex items-center gap-2 px-3 py-2 bg-black/30">
        <Link href={userId ? safeBack : "/"} className="h-9 rounded-lg bg-white/10 px-3 text-sm font-semibold leading-9 hover:bg-white/20">‹ Volver</Link>
        <div className="min-w-0 flex-1 truncate text-sm font-semibold">🎮 {game?.title || "Cargando…"}</div>
        {!game?.guest && <button onClick={() => setOffOpen((v) => !v)} disabled={!game} className="h-9 rounded-lg bg-white/10 px-3 text-sm font-semibold hover:bg-white/20 disabled:opacity-40" title="Jugar sin conexión">
          📲 <span className="hidden sm:inline">Sin conexión</span>
        </button>}
        {played && (
          <button onClick={() => { setRateOpen((v) => !v); setOffOpen(false); }} className="h-9 rounded-lg bg-amber-400 px-3 text-sm font-bold text-zinc-900 hover:bg-amber-300">
            ⭐ <span className="hidden sm:inline">Calificar</span>
          </button>
        )}
        <button onClick={fullscreen} className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/20" title="Pantalla completa" aria-label="Pantalla completa">⛶</button>
      </div>
      {offOpen && !game?.guest && (
        <div className="absolute right-3 top-14 z-10 w-80 rounded-2xl bg-card p-4 text-fg shadow-2xl ring-1 ring-line space-y-3 text-sm">
          <div className="font-bold">📲 Jugar sin conexión</div>
          {offSaved === false ? (
            <p className="text-red-700 dark:text-red-300">Este navegador no dejó guardarlo. Usá la descarga de abajo.</p>
          ) : (
            <p>
              ✓ {offSaved ? "Ya quedó guardado en este celular." : "Guardando en este celular…"} Sin internet, entrá a{" "}
              <b>riftea.com</b> (o a la app de Riftea) y vas a ver tus juegos guardados.
            </p>
          )}
          <a href="/sin-conexion.html" className="block rounded-xl bg-orange-500 px-3 py-2.5 text-center font-bold text-white hover:bg-orange-600">
            Ver mis juegos sin conexión
          </a>
          <button onClick={download} className="w-full rounded-xl bg-hover px-3 py-2.5 font-semibold hover:opacity-90">
            ⬇️ Descargar el archivo (.html)
          </button>
          <p className="text-xs text-muted">El archivo se abre con Chrome desde la carpeta Descargas.</p>
        </div>
      )}
      {rateOpen && (
        <div className="absolute right-3 top-14 z-10 w-72 rounded-2xl bg-card p-4 text-fg shadow-2xl ring-1 ring-line">
          <div className="font-bold">🎮 ¿Qué te pareció el juego?</div>
          <RateBox productId={id} compact refreshKey={rateKey} onRated={() => setTimeout(() => setRateOpen(false), 1200)} />
        </div>
      )}
      {err ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center">
          <div>
            <p className="mb-4">{err}</p>
            <Link href={`/marketplace/${id}`} className="rounded-xl bg-orange-500 px-5 py-3 font-bold">Ver el juego</Link>
          </div>
        </div>
      ) : game ? (
        <iframe
          ref={frameRef}
          title={game.title || "Juego"}
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          allow="autoplay; fullscreen; accelerometer *; gyroscope *; magnetometer *"
          className="w-full flex-1 border-0"
        />
      ) : (
        <div className="flex flex-1 items-center justify-center text-white/70">Cargando el juego…</div>
      )}
    </div>
  );
}

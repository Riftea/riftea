"use client";
// Jugar un juego comprado dentro de Riftea.
// El juego corre en un iframe con sandbox="allow-scripts" (sin allow-same-origin):
// no puede leer la sesión, las cookies ni nada de Riftea, ni abrir ventanas o cambiar de página.
// Guardado: el juego manda parent.postMessage({ game, ...números }) y acá se guarda por usuario;
// al abrir, si el juego trae el marcador /*RESTORE*/, se le pasa lo guardado con restore({...}).
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import RateBox from "@/components/products/RateBox";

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

export default function JugarPage() {
  return (
    <Suspense fallback={null}>
      <Jugar />
    </Suspense>
  );
}

function Jugar() {
  const { id } = useParams();
  const back = useSearchParams().get("from") || "/mis-compras";
  const safeBack = back.startsWith("/") && !back.startsWith("//") ? back : "/mis-compras";
  const { data: session, status } = useSession();
  const userId = session?.user?.id || null;
  const frameRef = useRef(null);
  const wrapRef = useRef(null);
  const [game, setGame] = useState(null); // { title, html }
  const [err, setErr] = useState("");
  const [played, setPlayed] = useState(false); // ya jugó: habilita calificar
  const [rateOpen, setRateOpen] = useState(false);
  const [rateKey, setRateKey] = useState(0);
  const playedRef = useRef(false);
  const markPlayed = () => {
    if (playedRef.current) return;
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

  const saveKey = userId ? `juego:${userId}:${id}` : null;

  useEffect(() => {
    if (status !== "authenticated") return;
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/play/${id}`, { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo abrir el juego");
        if (alive) setGame({ title: j.title, html: j.html });
      } catch (e) {
        if (alive) setErr(e.message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, status]);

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
    let html = game.html;
    if (saveKey && html.includes("/*RESTORE*/")) {
      let saved = null;
      try {
        saved = cleanSave(JSON.parse(localStorage.getItem(saveKey) || "null"));
      } catch {}
      if (saved) html = html.replace("/*RESTORE*/", `try{restore(${JSON.stringify(saved)})}catch(e){}`);
    }
    return html;
  }, [game, saveKey]);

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

  if (status === "unauthenticated") {
    return (
      <div className="min-h-screen bg-app pt-28 px-4 text-center text-fg">
        <p className="mb-4">Iniciá sesión para jugar.</p>
        <button onClick={() => signIn()} className="rounded-xl bg-orange-500 px-5 py-3 font-bold text-white">Iniciar sesión</button>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="fixed inset-0 z-[60] flex flex-col bg-[#141739] text-white">
      <div className="flex items-center gap-2 px-3 py-2 bg-black/30">
        <Link href={safeBack} className="h-9 rounded-lg bg-white/10 px-3 text-sm font-semibold leading-9 hover:bg-white/20">‹ Volver</Link>
        <div className="min-w-0 flex-1 truncate text-sm font-semibold">🎮 {game?.title || "Cargando…"}</div>
        <button onClick={download} disabled={!game} className="h-9 rounded-lg bg-white/10 px-3 text-sm font-semibold hover:bg-white/20 disabled:opacity-40" title="Descargar para jugar sin internet">
          ⬇️ <span className="hidden sm:inline">Sin internet</span>
        </button>
        {played && (
          <button onClick={() => setRateOpen((v) => !v)} className="h-9 rounded-lg bg-amber-400 px-3 text-sm font-bold text-zinc-900 hover:bg-amber-300">
            ⭐ <span className="hidden sm:inline">Calificar</span>
          </button>
        )}
        <button onClick={fullscreen} className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/20" title="Pantalla completa" aria-label="Pantalla completa">⛶</button>
      </div>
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

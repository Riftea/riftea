"use client";
// /carta → abre el HTML que le dejó Papá Noel. Apenas se abre, el regalo aparece en su billetera.
// Corre aislado (sandbox sin acceso a la cuenta), igual que los juegos.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";

const BTN = "inline-flex min-h-12 [@media(max-height:500px)]:min-h-9 items-center justify-center rounded-2xl px-5 text-lg font-black active:scale-95 transition";

async function markOpened() {
  for (let i = 0; i < 4; i++) {
    const r = await fetch("/api/me/carta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ open: true }) }).catch(() => null);
    if (r?.ok) return true;
    await new Promise((ok) => setTimeout(ok, 800));
  }
  return false;
}

export default function CartaPage() {
  const { status } = useSession();
  const [html, setHtml] = useState(null);
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  // Si el HTML avisa cuándo se descubre el regalo ({ riftea: "regalo" }), el botón espera hasta ahí
  const [found, setFound] = useState(false);
  const frame = useRef(null);
  const started = useRef(false);

  useEffect(() => {
    const onMsg = (e) => {
      if (e.source === frame.current?.contentWindow && e.data?.riftea === "regalo") setFound(true);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || started.current) return;
    started.current = true;
    (async () => {
      try {
        const r = await fetch("/api/me/carta/html", { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        if (r.status === 404) return setErr("No hay ningún regalo por ahora.");
        if (!r.ok) throw new Error();
        let code = j.html;
        if (!code) {
          const f = await fetch(j.url, { cache: "no-store" });
          if (!f.ok) throw new Error();
          code = await f.text();
        }
        if (!code.includes('riftea:"regalo"')) setFound(true);
        setHtml(code);
        setReady(await markOpened());
      } catch {
        setErr("No se pudo abrir. Probá de nuevo.");
      }
    })();
  }, [status]);

  if (status === "unauthenticated" || err)
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-5 px-6 text-center text-fg">
        <span className="text-7xl" aria-hidden="true">🎅</span>
        <p className="text-xl font-bold">{err || "Hay que entrar para ver el regalo"}</p>
        {err ? <Link href="/" className="font-bold underline">Volver al inicio</Link> : <button onClick={() => signIn(undefined, { callbackUrl: "/carta" })} className={`${BTN} bg-[#b8141f] text-white`}>ENTRAR</button>}
      </div>
    );

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#0b1a33] text-white">
      {html ? (
        <iframe ref={frame} title="Regalo de Papá Noel" srcDoc={html} sandbox="allow-scripts" allow="autoplay; fullscreen; accelerometer *; gyroscope *" className="w-full flex-1 border-0" />
      ) : (
        <p className="flex flex-1 items-center justify-center text-xl font-bold">🎅 Buscando tu regalo…</p>
      )}
      <div className="flex shrink-0 gap-3 bg-[#a31722] px-2.5 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] [@media(max-height:500px)]:pt-1 [@media(max-height:500px)]:pb-1">
        <Link href="/" className={`${BTN} bg-white/20`}>SALIR</Link>
        {ready && found && <Link href="/billetera" className={`${BTN} flex-1 bg-[#ffd75e] text-[#3a2604]`}>🎁 MI BILLETERA</Link>}
      </div>
    </div>
  );
}

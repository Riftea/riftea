"use client";
import Link from "next/link";
import { useRef, useEffect, useState } from "react";

export default function Player({html, owned, product}) {
  const frame = useRef(null);
  const key = owned ? "pio-v3-8" : "pio-v3-1";
  const [source, setSource] = useState("");
  useEffect(() => {
    const valid = z => z && Number.isInteger(z.n) && z.n >= 1 && z.n <= (owned ? 8 : 1)
      && [z.b,z.best].every(x => Number.isSafeInteger(x) && x >= 0);
    function receive(e) {
      if (e.source !== frame.current?.contentWindow || e.data?.game !== key || !valid(e.data)) return;
      const {n,b,best} = e.data;
      try { localStorage.setItem(key, JSON.stringify({n,b,best})); } catch {}
    }
    window.addEventListener("message", receive);
    let init = "";
    try {
      const z = JSON.parse(localStorage.getItem(key));
      if (valid(z)) init = 'restore({n:'+z.n+',b:'+z.b+',best:'+z.best+'});';
    } catch {}
    setSource(html.replace("/*RESTORE*/",init));
    return () => window.removeEventListener("message",receive);
  }, [html,key,owned]);
  function download() {
    const url = URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
    const a = document.createElement("a");
    a.href=url; a.download="Ticketito-PioPop.html"; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  return <main className="mx-auto max-w-4xl p-3">
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div><h1 className="font-black text-xl">Riftea Arcade</h1>
      <p className="text-sm">Ticketito · Pío Pop · {owned ? "8 niveles" : "Demo gratuita"}</p></div>
      <div className="flex gap-3 text-sm font-bold">
        <button onClick={()=>frame.current?.requestFullscreen?.().catch(()=>{})}>Pantalla completa</button>
        {owned ? <button onClick={download}>Descargar para jugar offline</button> :
        product && <Link href={'/marketplace/'+encodeURIComponent(product)}>Ver juego completo →</Link>}
      </div>
    </div>
    <iframe ref={frame} title="Pío Pop con Ticketito" className="w-full rounded-2xl border-0" style={{height:"max(480px, 75dvh)"}} sandbox="allow-scripts" allowFullScreen srcDoc={source}/>
    <p className="py-3 text-sm">El progreso se guarda en este navegador al superar cada nivel si el almacenamiento está disponible. Las monedas son solo del juego y no otorgan chances.</p>
  </main>;
}

"use client";
// Un álbum tipo libro: hojas con espacios numerados; las figuritas que conseguís las pegás vos
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { RARITY } from "@/components/albums/StickerCard";
import AlbumBook from "@/components/albums/AlbumBook";
import { sfx } from "@/lib/sfx";

export default function AlbumPage() {
  const { id } = useParams();
  const { status } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [fresh, setFresh] = useState(() => new Set());
  const [pasting, setPasting] = useState(false);
  const goTo = useRef(null);
  // Celu acostado: el álbum abierto entero y las figuritas abajo
  const [land, setLand] = useState(false);
  const [vh, setVh] = useState(0);
  useEffect(() => {
    const m = window.matchMedia("(orientation: landscape) and (max-height: 560px)");
    const on = () => {
      setLand(m.matches);
      setVh(window.innerHeight);
    };
    on();
    m.addEventListener("change", on);
    window.addEventListener("resize", on);
    return () => {
      m.removeEventListener("change", on);
      window.removeEventListener("resize", on);
    };
  }, []);

  const load = () =>
    fetch(`/api/albums/${id}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "No encontrado");
        setData(j);
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [id, status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function review(st) {
    const note = st === "REJECTED" ? window.prompt("¿Por qué no se aprueba? (lo ve el artista)") || "" : "";
    setBusy(true);
    await fetch(`/api/albums/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: st, note }) });
    setBusy(false);
    load();
  }

  // ---- Pegar a mano: arrastrás la figurita desde abajo hasta su lugar. Mientras la tenés apretada la
  // acomodás; al soltarla queda pegada como cayó (un poco torcida o corrida, dentro de su lugar). ----
  const [drag, setDrag] = useState(null); // { st, x, y, w, h, r, to? }
  const [hint, setHint] = useState("");
  const press = useRef(null);
  const dragRef = useRef(null);
  useEffect(() => {
    dragRef.current = drag;
  }, [drag]);
  const hintT = useRef(null);
  const say = (t) => {
    setHint(t);
    clearTimeout(hintT.current);
    hintT.current = setTimeout(() => setHint(""), 2600);
  };

  const slotRect = (sid) => {
    const el = document.querySelector(`[data-slot="${sid}"]`);
    const r = el?.getBoundingClientRect();
    return r && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight ? r : null;
  };

  const onTrayDown = (e, st) => {
    if (pasting) return;
    press.current = { st, x0: e.clientX, y0: e.clientY, id: e.pointerId, started: false };
  };
  // Con otro dedo (o la ruedita del mouse) la girás mientras la tenés agarrada
  const twist = useRef(null); // { id, x, y, a0, r0 }
  const angle = (ax, ay, bx, by) => (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  const clampR = (r) => Math.max(-12, Math.min(12, r));

  useEffect(() => {
    const down = (e) => {
      const p = press.current;
      const d = dragRef.current;
      if (!p?.started || !d || d.to || e.pointerId === p.id) return;
      twist.current = { id: e.pointerId, x: e.clientX, y: e.clientY, a0: angle(d.x, d.y, e.clientX, e.clientY), r0: d.r };
    };
    const move = (e) => {
      const t = twist.current;
      const d0 = dragRef.current;
      if (t && d0 && !d0.to) {
        if (e.pointerId === t.id) {
          t.x = e.clientX;
          t.y = e.clientY;
        }
        const r = clampR(t.r0 + angle(d0.x, d0.y, t.x, t.y) - t.a0);
        if (e.pointerId === t.id) return setDrag((dd) => (dd ? { ...dd, r: Math.round(r * 10) / 10 } : dd));
      }
      const p = press.current;
      if (!p || (p.started && e.pointerId !== p.id)) return;
      if (!p.started) {
        const dx = e.clientX - p.x0;
        const dy = e.clientY - p.y0;
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) return (press.current = null); // está deslizando la bandeja
        if (Math.abs(dy) < 8) return;
        p.started = true;
        const any = document.querySelector("[data-slot]")?.getBoundingClientRect();
        const w = any?.width || 96;
        const h = any?.height || 128;
        setDrag({ st: p.st, x: e.clientX, y: e.clientY, w, h, r: Math.round((Math.random() * 14 - 7) * 10) / 10 });
        goTo.current?.(p.st.id);
        sfx.flip();
        try {
          navigator.vibrate?.(15);
        } catch {}
      }
      setDrag((dd) => (dd && !dd.to ? { ...dd, x: e.clientX, y: e.clientY } : dd));
    };
    const up = (e) => {
      if (twist.current && e.pointerId === twist.current.id) return (twist.current = null);
      const p = press.current;
      if (p?.started && e.pointerId !== p.id) return;
      twist.current = null;
      press.current = null;
      if (!p) return;
      if (!p.started) {
        // un toque: vamos a su hoja y avisamos cómo se pega
        goTo.current?.(p.st.id);
        return say(`Arrastrá la #${p.st.number} hasta su lugar en el álbum`);
      }
      const d = dragRef.current;
      if (!d) return;
      {
        const rect = slotRect(d.st.id);
        if (!rect) {
          say(`La #${d.st.number} va en otra hoja. Esperá que pase y probá de nuevo.`);
          return setDrag(null);
        }
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let ox = (e.clientX - cx) / rect.width;
        let oy = (e.clientY - cy) / rect.height;
        if (Math.hypot(ox, oy) > 1.1) {
          say(`Soltala sobre el lugar #${d.st.number}`);
          return setDrag(null);
        }
        // queda dentro de un radio razonable de su lugar
        const R = 0.13;
        const dist = Math.hypot(ox, oy);
        if (dist > R) {
          ox = (ox / dist) * R;
          oy = (oy / dist) * R;
        }
        const place = { x: +ox.toFixed(3), y: +oy.toFixed(3), r: d.r };
        stick(d.st, place);
        setDrag({ ...d, to: { x: cx + ox * rect.width, y: cy + oy * rect.height, w: rect.width, h: rect.height } });
      }
    };
    const wheel = (e) => {
      const d = dragRef.current;
      if (!d || d.to) return;
      e.preventDefault();
      setDrag((dd) => (dd ? { ...dd, r: clampR(dd.r + (e.deltaY > 0 ? 2 : -2)) } : dd));
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasting]);

  // Mientras arrastrás, que la página no se mueva
  useEffect(() => {
    if (!drag || drag.to) return;
    const stop = (e) => e.preventDefault();
    window.addEventListener("touchmove", stop, { passive: false });
    return () => window.removeEventListener("touchmove", stop);
  }, [drag]);

  const [tearAsk, setTearAsk] = useState(false);
  async function tearOff(st) {
    for (let k = 0; k < 4; k++) setTimeout(() => sfx.rip(), k * 70);
    try {
      navigator.vibrate?.([20, 30, 20, 30, 40]);
    } catch {}
    setZoom(null);
    setTearAsk(false);
    setData((dd) => ({
      ...dd,
      progress: { ...dd.progress, have: dd.progress.have - (st.count <= 1 ? 1 : 0) },
      album: { ...dd.album, stickers: dd.album.stickers.map((x) => (x.id === st.id ? { ...x, pasted: false, place: null, count: Math.max(0, x.count - 1) } : x)) },
    }));
    const r = await fetch(`/api/albums/${id}/paste`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stickerId: st.id }) }).catch(() => null);
    if (!r?.ok) load();
    say(st.count > 1 ? `Arrancaste la #${st.number}. Te queda una para volver a pegar.` : `Arrancaste la #${st.number}. Se perdió.`);
  }

  function stick(st, place) {
    setPasting(true);
    setTimeout(() => {
      setData((dd) => ({ ...dd, album: { ...dd.album, stickers: dd.album.stickers.map((x) => (x.id === st.id ? { ...x, pasted: true, place } : x)) } }));
      setFresh((f) => new Set(f).add(st.id));
      setDrag(null);
      setPasting(false);
      sfx.stick();
      try {
        navigator.vibrate?.(30);
      } catch {}
    }, 170);
    fetch(`/api/albums/${id}/paste`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placements: [{ id: st.id, ...place }] }),
    }).catch(() => {});
  }

  if (error) return <div className="min-h-screen bg-app p-8 text-center text-muted">{error}</div>;
  if (!data) return <div className="min-h-screen bg-app p-8 text-center text-muted">Cargando…</div>;
  const a = data.album;
  const { have, total } = data.progress;
  const toPaste = a.stickers.filter((x) => x.count > 0 && !x.pasted);
  const repeated = a.stickers.reduce((n, x) => n + Math.max(0, (x.count || 0) - 1), 0);

  const trayItems = (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {toPaste.map((st) => (
                <button
                  key={st.id}
                  disabled={pasting}
                  onPointerDown={(e) => onTrayDown(e, st)}
                  className={`relative w-16 shrink-0 select-none overflow-hidden rounded-md bg-white p-[2px] shadow ${drag?.st.id === st.id ? "opacity-30" : ""}`}
                  style={{ touchAction: "pan-x" }}
                  aria-label={`Pegar la ${st.number}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={st.thumbUrl || st.imageUrl} alt="" draggable={false} className="pointer-events-none aspect-[3/4] w-full rounded object-cover" />
                  <span className="absolute left-0.5 top-0.5 rounded bg-black/70 px-1 text-[9px] font-black text-white">{st.number}</span>
                </button>
              ))}
    </div>
  );

  const book = (
    <AlbumBook
      album={a}
      have={have}
      total={total}
      preview={preview}
      freshIds={fresh}
      goToRef={goTo}
      onPaste={(st) => say(`Arrastrá la #${st.number} desde "Para pegar" hasta acá`)}
      onZoom={setZoom}
      maxH={land ? Math.max(180, vh - 30 - (toPaste.length ? 78 : 22) - 10) : 0}
      compact={land}
    />
  );

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      {land && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-app px-3 pt-1">
          <div className="flex h-[30px] shrink-0 items-center gap-3 text-sm">
            <Link href="/albumes" className="text-muted">←</Link>
            <span className="font-black">{a.title}</span>
            <span className="text-muted">{have}/{total}</span>
          </div>
          <div className="flex min-h-0 flex-1 items-center">
            <div className="w-full">{book}</div>
          </div>
          {toPaste.length > 0 ? (
            <div className="shrink-0 border-t border-line pt-1.5">
              <div className="flex items-center gap-3">
                <div className="w-20 shrink-0 text-[10px] font-bold leading-tight text-muted">📥 Para pegar ({toPaste.length}) · arrastrala hacia arriba</div>
                <div className="min-w-0 flex-1 [&_button]:w-12">{trayItems}</div>
              </div>
            </div>
          ) : (
            <div className="h-[22px] shrink-0 text-center text-[11px] text-muted">No tenés figuritas para pegar.</div>
          )}
        </div>
      )}
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-8 pb-24">
        <Link href="/albumes" className="text-sm text-muted hover:underline">← Álbumes</Link>

        {a.status !== "APPROVED" && (
          <div className={`rounded-xl p-3 text-sm ${a.status === "REJECTED" ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-amber-500/10 text-amber-800 dark:text-amber-200"}`}>
            {a.status === "PENDING" ? "⏳ Este álbum está esperando aprobación. Solo lo ven el artista y el superadmin." : `❌ No aprobado${a.reviewNote ? `: ${a.reviewNote}` : ""}`}
            {data.canReview && a.status === "PENDING" && (
              <div className="mt-2 flex gap-2">
                <button disabled={busy} onClick={() => review("APPROVED")} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white">✅ Aprobar</button>
                <button disabled={busy} onClick={() => review("REJECTED")} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white">Rechazar</button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold">{a.title}</h1>
            <p className="text-sm text-muted">
              de <Link href={a.artistProfile} className="font-semibold hover:underline">{a.artist}</Link> · {have}/{total} figuritas
            </p>
          </div>
          {data.canPreview && (
            <button onClick={() => setPreview((v) => !v)} className="rounded-xl border border-line bg-card px-3 py-1.5 text-xs font-bold">
              {preview ? "🙈 Ocultar figuritas" : "👁 Ver todas (admin)"}
            </button>
          )}
        </div>

        {status !== "authenticated" && <p className="text-sm text-muted">Iniciá sesión para pegar tus figuritas.</p>}

        {toPaste.length > 0 && (
          <div className="rounded-2xl border border-orange-300 bg-orange-50 p-3 dark:bg-orange-500/10">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-bold">📥 Para pegar ({toPaste.length})</span>

            </div>
            {trayItems}
            <p className="mt-1 text-[11px] text-muted">Agarrá una figurita y arrastrala hasta su lugar. Con otro dedo la girás. Al soltarla queda pegada.</p>
          </div>
        )}

        {!land && book}

        {repeated > 0 && <p className="text-center text-xs text-muted">Tenés {repeated} repetida{repeated > 1 ? "s" : ""}.</p>}
        <p className="text-xs text-muted">Los sobres se ganan jugando: 1 por duelo ganado y hasta 1 por juego por día.</p>
      </div>

      {drag && (
        <div
          className="pointer-events-none fixed z-[95] overflow-hidden rounded-md bg-white p-[3px]"
          style={{
            width: drag.to ? drag.to.w : drag.w,
            height: drag.to ? drag.to.h : drag.h,
            left: (drag.to ? drag.to.x : drag.x) - (drag.to ? drag.to.w : drag.w) / 2,
            top: (drag.to ? drag.to.y : drag.y) - (drag.to ? drag.to.h : drag.h) / 2,
            transform: `rotate(${drag.r}deg) scale(${drag.to ? 1 : 1.1})`,
            boxShadow: drag.to ? "0 2px 6px rgba(0,0,0,.25)" : "0 22px 30px -8px rgba(0,0,0,.5)",
            transition: drag.to ? "all .17s ease-in" : "transform .15s, box-shadow .15s",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={drag.st.thumbUrl || drag.st.imageUrl} alt="" className="h-full w-full rounded-[4px] object-cover" />
        </div>
      )}
      {hint && (
        <div className="fixed inset-x-0 bottom-6 z-[96] mx-auto w-fit max-w-[90vw] rounded-full bg-zinc-900/90 px-4 py-2 text-center text-sm font-semibold text-white shadow-lg">{hint}</div>
      )}

      {zoom && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-6"
          onClick={() => {
            setZoom(null);
            setTearAsk(false);
          }}
        >
          <div className="max-w-sm space-y-3 text-center text-white" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={zoom.imageUrl} alt="" className="max-h-[70vh] w-auto rounded-2xl" />
            <div className="font-bold">
              #{zoom.number} {zoom.title || ""} · {RARITY[zoom.rarity]?.label}
              {zoom.count > 1 ? ` · tenés ${zoom.count}` : ""}
            </div>
            {zoom.pasted && !tearAsk && (
              <button onClick={() => setTearAsk(true)} className="block w-full text-sm text-white/70 underline">
                Está mal pegada: arrancarla
              </button>
            )}
            {zoom.pasted && tearAsk && (
              <div className="rounded-xl bg-red-500/20 p-3 text-sm">
                <p className="font-semibold">Si la arrancás se rompe y no se recupera.{zoom.count > 1 ? " Te queda una repetida para volver a pegar." : ""}</p>
                <div className="mt-2 flex justify-center gap-2">
                  <button onClick={() => tearOff(zoom)} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold">Sí, arrancarla</button>
                  <button onClick={() => setTearAsk(false)} className="rounded-lg bg-white/15 px-3 py-1.5">No</button>
                </div>
              </div>
            )}
            <button
              onClick={() => {
                setZoom(null);
                setTearAsk(false);
              }}
              className="rounded-xl bg-white/15 px-4 py-2"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

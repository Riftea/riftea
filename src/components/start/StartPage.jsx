"use client";
// Página de inicio propia:
// - Cuenta en qué secciones entra cada usuario (en este aparato). Si entró a la misma en 3 días
//   distintos, le pregunta una vez si quiere que Riftea abra directo ahí.
// - Al abrir Riftea en "/" (una vez por pestaña), lo lleva a la página elegida.
// - "/?elegir-inicio=1" abre el selector (desde el menú del perfil).
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { START_PAGES, sectionOf, startPageLabel } from "@/lib/start-page";

const DAYS_TO_ASK = 3;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
const ss = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} },
};
const ls = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

export default function StartPage() {
  const { data: session, status } = useSession();
  const uid = session?.user?.id || null;
  const pathname = usePathname();
  const router = useRouter();
  const [pref, setPref] = useState(null); // { page, declined }
  const [ask, setAsk] = useState(null); // sección a ofrecer
  const [picker, setPicker] = useState(false);
  const firstPath = useRef(null);

  if (firstPath.current === null && typeof window !== "undefined") firstPath.current = window.location.pathname + window.location.search;

  // Cargar preferencia
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    fetch("/api/me/start-page", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && setPref({ page: j.page || null, declined: j.declined || [] }))
      .catch(() => alive && setPref({ page: null, declined: [] }));
    return () => {
      alive = false;
    };
  }, [uid]);

  // Abrir directo en la página elegida (solo al abrir Riftea en el inicio, una vez por pestaña)
  useEffect(() => {
    if (!uid || !pref || ss.get("rf_start_done")) return;
    ss.set("rf_start_done", "1");
    if (pref.page && firstPath.current === "/" && pathname === "/") router.replace(pref.page);
  }, [uid, pref, pathname, router]);

  // Selector desde el menú
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("elegir-inicio") === "1") {
      ss.set("rf_start_done", "1");
      setPicker(true);
    }
  }, [pathname]);

  // Contar visitas y preguntar
  useEffect(() => {
    if (!uid || !pref) return;
    const sec = sectionOf(pathname || "");
    if (!sec) return;
    const key = `rf_visits:${uid}`;
    const all = ls.get(key) || {};
    const days = new Set(all[sec] || []);
    days.add(today());
    all[sec] = [...days].slice(-10);
    ls.set(key, all);
    if (days.size >= DAYS_TO_ASK && pref.page !== sec && !pref.declined.includes(sec) && !ss.get("rf_start_asked")) {
      const t = setTimeout(() => {
        ss.set("rf_start_asked", "1");
        setAsk(sec);
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [uid, pref, pathname]);

  const save = useCallback(async (body) => {
    const r = await fetch("/api/me/start-page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (j?.ok) setPref({ page: j.page || null, declined: j.declined || [] });
  }, []);

  if (status !== "authenticated") return null;

  return (
    <>
      {ask && (
        <div className="fixed inset-x-3 bottom-28 z-50 mx-auto max-w-md rounded-2xl bg-card p-4 shadow-2xl ring-1 ring-line lg:bottom-6">
          <p className="text-sm text-fg">
            Entrás seguido a <b>{startPageLabel(ask)}</b>. ¿Querés que se abra directo acá cuando entres a Riftea?
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => {
                save({ page: ask });
                setAsk(null);
              }}
              className="flex-1 rounded-xl bg-orange-500 py-2 text-sm font-bold text-white hover:bg-orange-600"
            >
              Sí
            </button>
            <button
              onClick={() => {
                save({ decline: ask });
                setAsk(null);
              }}
              className="flex-1 rounded-xl bg-hover py-2 text-sm font-semibold text-fg"
            >
              No, gracias
            </button>
          </div>
          <p className="mt-2 text-[11px] text-muted">Lo cambiás cuando quieras en tu menú → Página de inicio.</p>
        </div>
      )}

      {picker && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4" onClick={() => setPicker(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-card p-5 shadow-2xl ring-1 ring-line" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-fg">Página de inicio</h2>
            <p className="mt-1 text-sm text-muted">Elegí qué se abre cuando entrás a Riftea.</p>
            <div className="mt-4 grid gap-1.5">
              {[{ path: null, label: "El inicio de Riftea" }, ...START_PAGES].map((o) => {
                const on = (pref?.page || null) === o.path;
                return (
                  <button
                    key={o.path || "home"}
                    onClick={async () => {
                      await save({ page: o.path });
                      setPicker(false);
                      router.replace(o.path || "/");
                    }}
                    className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-left text-sm ring-1 ${on ? "bg-orange-500/10 font-bold text-fg ring-orange-500" : "text-fg ring-line hover:bg-hover"}`}
                  >
                    {o.label}
                    {on && <span className="text-orange-600 dark:text-orange-400">✓</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

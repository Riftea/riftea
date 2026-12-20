"use client";
// Actividad de usuarios (solo superadmin): quiénes están entrando a Riftea.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

const TZ = "America/Argentina/Buenos_Aires";
function ago(d) {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 90) return "recién";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  const days = Math.round(s / 86400);
  return days === 1 ? "ayer" : `hace ${days} días`;
}
const dayLabel = (k) =>
  new Date(`${k}T12:00:00Z`).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", timeZone: TZ });

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className="mt-1 text-3xl font-extrabold tabular-nums">{value ?? "—"}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export default function ActividadPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (status === "loading") return;
    if (String(session?.user?.role || "").toUpperCase() !== "SUPERADMIN") {
      router.replace("/admin");
      return;
    }
    fetch("/api/admin/activity", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j.ok ? setData(j) : setErr("No se pudo cargar")))
      .catch(() => setErr("No se pudo cargar"));
  }, [status, session?.user?.role, router]);

  const t = data?.totals;
  const max = Math.max(1, ...(data?.series || []).map((d) => Math.max(d.active, d.new)));

  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
        <div>
          <Link href="/admin" className="text-sm text-muted hover:underline">← Panel</Link>
          <h1 className="mt-2 text-3xl font-extrabold">Actividad</h1>
          <p className="text-sm text-muted">Usuarios con sesión iniciada que entraron a Riftea. Hora de Argentina.</p>
        </div>
        {err && <p className="text-red-600">{err}</p>}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat label="Entraron hoy" value={t?.activeToday} />
          <Stat label="Últimos 7 días" value={t?.active7} />
          <Stat label="Últimos 30 días" value={t?.active30} />
          <Stat label="Usuarios en total" value={t?.totalUsers} />
          <Stat label="Nuevos hoy" value={t?.newToday} />
          <Stat label="Nuevos en 7 días" value={t?.new7} />
          <Stat label="Nuevos en 30 días" value={t?.new30} />
        </div>

        <div className="rounded-2xl border border-line bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="font-bold">Últimos 14 días</div>
            <div className="flex gap-3 text-xs text-muted">
              <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-orange-500" /> Entraron</span>
              <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-violet-500" /> Nuevos</span>
            </div>
          </div>
          <div className="flex h-40 items-end gap-0.5 sm:gap-1.5">
            {(data?.series || []).map((d) => (
              <div key={d.day} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${dayLabel(d.day)}: ${d.active} entraron, ${d.new} nuevos`}>
                <div className="flex h-32 w-full items-end justify-center gap-0.5">
                  <div className="w-1/2 rounded-t bg-orange-500" style={{ height: `${(d.active / max) * 100}%` }} />
                  <div className="w-1/2 rounded-t bg-violet-500" style={{ height: `${(d.new / max) * 100}%` }} />
                </div>
                <div className="text-[10px] text-muted whitespace-nowrap">
                  <span className="sm:hidden">{Number(d.day.slice(8, 10))}</span>
                  <span className="hidden sm:inline">{dayLabel(d.day)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-card">
          <div className="border-b border-line p-4 font-bold">Últimos que entraron</div>
          {!data ? (
            <p className="p-4 text-sm text-muted">Cargando…</p>
          ) : data.recent.length === 0 ? (
            <p className="p-4 text-sm text-muted">Todavía no hay registros. Se empiezan a contar desde ahora.</p>
          ) : (
            <ul>
              {data.recent.map((u) => (
                <li key={u.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                  {u.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={u.image} alt="" className="h-9 w-9 rounded-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="grid h-9 w-9 place-items-center rounded-full bg-hover">👤</div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">
                      {u.name || "(sin nombre)"}
                      {Date.now() - new Date(u.createdAt).getTime() < 7 * 86400000 && (
                        <span className="ml-2 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">NUEVO</span>
                      )}
                    </div>
                    <div className="truncate text-xs text-muted">{u.email}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold">{ago(u.lastSeenAt)}</div>
                    <div className="text-xs text-muted">{u.daysActive} {u.daysActive === 1 ? "día" : "días"} activo</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";
// Zona de un servicio: el organizador marca el centro en el mapa y elige hasta dónde llega.
// Al público se le muestra un círculo (zona aproximada), nunca la dirección exacta.
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { SERVICE_RADII_KM } from "@/lib/service-zone";
import Tip from "@/components/tikito/Tip";

const AR_CENTER = [-34.6037, -58.3816]; // Obelisco, por defecto
const TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const zoomFor = (km) => (km <= 3 ? 13 : km <= 5 ? 12 : km <= 10 ? 11 : km <= 20 ? 10 : 8);

async function loadLeaflet() {
  const mod = await import("leaflet");
  return mod.default || mod;
}

/** Editor: value = { zone, lat, lng, radiusKm } */
export function ServiceZonePicker({ value, onChange, disabled = false }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const layers = useRef({});
  const v = value || {};
  const radiusKm = v.radiusKm || 10;
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(v);
  latest.current = v;

  const set = (patch) => onChange?.({ radiusKm: 10, ...latest.current, ...patch });

  // Crear el mapa una vez
  useEffect(() => {
    let alive = true;
    (async () => {
      const L = await loadLeaflet();
      if (!alive || !boxRef.current || mapRef.current) return;
      const start = v.lat != null ? [v.lat, v.lng] : AR_CENTER;
      const map = L.map(boxRef.current, { scrollWheelZoom: false }).setView(start, v.lat != null ? zoomFor(radiusKm) : 11);
      L.tileLayer(TILES, { attribution: ATTR, maxZoom: 18 }).addTo(map);
      const icon = L.divIcon({ className: "", html: '<div style="font-size:30px;line-height:30px;transform:translate(-50%,-100%)">📍</div>', iconSize: [0, 0] });
      const marker = L.marker(start, { draggable: !disabled, icon });
      const circle = L.circle(start, { radius: radiusKm * 1000, color: "#f97316", weight: 2, fillOpacity: 0.12 });
      if (v.lat != null) {
        marker.addTo(map);
        circle.addTo(map);
      }
      marker.on("dragend", () => {
        const p = marker.getLatLng();
        set({ lat: p.lat, lng: p.lng });
      });
      map.on("click", (e) => !disabled && set({ lat: e.latlng.lat, lng: e.latlng.lng }));
      mapRef.current = map;
      layers.current = { L, marker, circle };
      setTimeout(() => map.invalidateSize(), 200);
    })();
    return () => {
      alive = false;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reflejar cambios de punto o radio
  useEffect(() => {
    const map = mapRef.current;
    const { marker, circle } = layers.current;
    if (!map || !marker || v.lat == null) return;
    const p = [v.lat, v.lng];
    marker.setLatLng(p);
    circle.setLatLng(p);
    circle.setRadius(radiusKm * 1000);
    if (!map.hasLayer(marker)) marker.addTo(map);
    if (!map.hasLayer(circle)) circle.addTo(map);
  }, [v.lat, v.lng, radiusKm]);

  const fit = (lat, lng, km = radiusKm) => mapRef.current?.setView([lat, lng], zoomFor(km));

  async function search(e) {
    e?.preventDefault();
    const text = q.trim();
    if (text.length < 3) return;
    setBusy(true);
    setMsg("");
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ar&q=${encodeURIComponent(text)}`;
      const r = await fetch(url, { headers: { "Accept-Language": "es" } });
      const [hit] = await r.json();
      if (!hit) throw new Error("No encontré ese lugar. Probá con barrio y ciudad, o tocá el mapa.");
      const lat = Number(hit.lat), lng = Number(hit.lon);
      set({ lat, lng, zone: v.zone || text });
      fit(lat, lng);
    } catch (err) {
      setMsg(err.message || "No se pudo buscar. Tocá el mapa para marcar.");
    } finally {
      setBusy(false);
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setMsg("Tu navegador no permite ubicación. Buscá o tocá el mapa.");
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false);
        set({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        fit(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setBusy(false);
        setMsg("No pude tomar tu ubicación. Buscá o tocá el mapa.");
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-sm font-medium text-fg mb-2">
          Zona donde prestás el servicio <span className="text-orange-600">*</span>
          <Tip>Marcá dónde atendés y hasta dónde llegás. La gente ve solo un círculo aproximado, nunca tu dirección.</Tip>
        </label>
        <input
          type="text"
          value={v.zone || ""}
          onChange={(e) => set({ zone: e.target.value })}
          placeholder="Ej: Palermo, CABA"
          maxLength={120}
          disabled={disabled}
          className="w-full bg-hover border border-line rounded-xl px-4 py-3.5 text-fg placeholder:text-subtle focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && search(e)}
          placeholder="Buscar dirección o barrio…"
          disabled={disabled}
          className="min-w-0 basis-full sm:basis-auto sm:flex-1 bg-hover border border-line rounded-xl px-4 py-2.5 text-sm text-fg placeholder:text-subtle"
        />
        <button type="button" onClick={search} disabled={disabled || busy} className="flex-1 sm:flex-none rounded-xl bg-card ring-1 ring-line px-3 py-2.5 text-sm font-semibold hover:bg-hover disabled:opacity-50">
          🔎 Buscar
        </button>
        <button type="button" onClick={useMyLocation} disabled={disabled || busy} className="flex-1 sm:flex-none rounded-xl bg-card ring-1 ring-line px-3 py-2.5 text-sm font-semibold hover:bg-hover disabled:opacity-50">
          📍 Mi ubicación
        </button>
      </div>

      <div ref={boxRef} className="h-64 w-full overflow-hidden rounded-xl ring-1 ring-line relative z-0 isolate" />
      <p className="text-xs text-muted">
        Tocá el mapa o arrastrá el 📍 hasta donde atendés. <b>El público ve solo la zona (el círculo), no tu dirección.</b>
      </p>
      {msg && <p className="text-xs text-red-700 dark:text-red-300">{msg}</p>}

      <div>
        <span className="block text-sm font-medium text-fg mb-2">¿Hasta qué distancia llegás?</span>
        <div className="flex flex-wrap gap-2">
          {SERVICE_RADII_KM.map((km) => (
            <button
              key={km}
              type="button"
              disabled={disabled}
              onClick={() => {
                set({ radiusKm: km });
                if (v.lat != null) fit(v.lat, v.lng, km);
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${
                radiusKm === km ? "bg-orange-500 text-white ring-orange-500" : "bg-card ring-line hover:bg-hover"
              }`}
            >
              {km} km
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Solo lectura, para la página del sorteo. area = { zone, lat, lng, radiusKm } */
export function ServiceZoneMap({ area }) {
  const boxRef = useRef(null);
  useEffect(() => {
    if (!area || area.lat == null) return;
    let map;
    let alive = true;
    (async () => {
      const L = await loadLeaflet();
      if (!alive || !boxRef.current) return;
      map = L.map(boxRef.current, { scrollWheelZoom: false, dragging: true, zoomControl: true }).setView([area.lat, area.lng], zoomFor(area.radiusKm));
      L.tileLayer(TILES, { attribution: ATTR, maxZoom: 16 }).addTo(map);
      L.circle([area.lat, area.lng], { radius: area.radiusKm * 1000, color: "#f97316", weight: 2, fillOpacity: 0.15 }).addTo(map);
      setTimeout(() => map.invalidateSize(), 200);
    })();
    return () => {
      alive = false;
      map?.remove();
    };
  }, [area]);
  if (!area || area.lat == null) return null;
  return (
    <div>
      <div ref={boxRef} className="h-48 w-full overflow-hidden rounded-xl ring-1 ring-line relative z-0 isolate" />
      <p className="mt-1.5 text-xs text-muted">
        📍 <b className="text-fg">{area.zone}</b> · hasta {area.radiusKm} km. Zona aproximada.
      </p>
    </div>
  );
}

// Zona de un premio de tipo servicio: centro + radio. Al público se le muestra redondeada (~1 km).
export const SERVICE_CATEGORY = "Servicios";
export const SERVICE_RADII_KM = [3, 5, 10, 20, 50];

/** Valida y normaliza. Devuelve { ok, data } o { ok:false, error }. */
export function parseServiceZone({ serviceZone, serviceLat, serviceLng, serviceRadiusKm }) {
  const zone = String(serviceZone || "").trim().slice(0, 120);
  const lat = Number(serviceLat);
  const lng = Number(serviceLng);
  const r = Math.trunc(Number(serviceRadiusKm));
  if (zone.length < 3) return { ok: false, error: "Escribí la zona donde prestás el servicio (ej: Palermo, CABA)." };
  // Argentina, con margen
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -56 || lat > -21 || lng < -74 || lng > -53) {
    return { ok: false, error: "Marcá en el mapa dónde prestás el servicio." };
  }
  if (!SERVICE_RADII_KM.includes(r)) return { ok: false, error: "Elegí hasta qué distancia llegás." };
  return { ok: true, data: { serviceZone: zone, serviceLat: lat, serviceLng: lng, serviceRadiusKm: r } };
}

/** Versión pública: centro redondeado a 2 decimales (~1 km), sin la ubicación exacta. */
export function publicServiceZone(r) {
  if (!r || r.serviceLat == null || r.serviceLng == null) return null;
  return {
    zone: r.serviceZone || "",
    lat: Math.round(r.serviceLat * 100) / 100,
    lng: Math.round(r.serviceLng * 100) / 100,
    radiusKm: r.serviceRadiusKm || 10,
  };
}

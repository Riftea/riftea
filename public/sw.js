/* Service worker de Riftea: instalar la app, notificaciones y juegos sin conexión.
   El sitio siempre va por la red (versión más nueva). Solo se guarda la página /sin-conexion.html:
   si no hay internet, cualquier página de Riftea muestra los juegos guardados en el celu. */
const OFFLINE_CACHE = "riftea-offline-v1";
const OFFLINE_URLS = ["/sin-conexion.html", "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(OFFLINE_CACHE).then((c) => c.addAll(OFFLINE_URLS)).catch(() => {}).then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("riftea-offline-") && k !== OFFLINE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // La página de juegos sin conexión: red primero (y se actualiza la copia), si no hay red la copia
  if (OFFLINE_URLS.includes(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(OFFLINE_CACHE).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(() => caches.match(url.pathname))
    );
    return;
  }
  // Navegación sin internet → juegos guardados
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match("/sin-conexion.html")));
  }
});

// Notificaciones push (se activan cuando el servidor tenga las claves)
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Riftea", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Riftea", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/badge-96.png", // silueta blanca con fondo transparente: Android la pinta en la barra de arriba
      data: { url: data.url || "/" },
      // Avisos que se repiten: reemplazan al anterior, pero vuelven a sonar y vibrar
      ...(data.tag ? { tag: data.tag, renotify: true, requireInteraction: true, vibrate: [200, 100, 200, 100, 400] } : {}),
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});

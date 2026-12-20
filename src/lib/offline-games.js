// Juegos guardados en el celu para jugar sin internet (IndexedDB del navegador).
// Los lee también /sin-conexion.html (página estática que el service worker muestra sin conexión).
const DB = "riftea-offline";
const STORE = "games";

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineGame({ userId, productId, title, html, coverUrl }) {
  if (typeof indexedDB === "undefined" || !userId || !productId || !html) return false;
  try {
    const db = await open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ key: `${userId}:${productId}`, userId, productId, title, html, coverUrl: coverUrl || null, savedAt: Date.now() });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

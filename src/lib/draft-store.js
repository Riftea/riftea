"use client";
// Borradores guardados en el navegador (IndexedDB): soportan archivos (File/Blob),
// así una publicación a medio cargar sobrevive a un refresco o a cerrar la pestaña.
const DB = "riftea-borradores";
const STORE = "drafts";

function open() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("sin IndexedDB"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const getDraft = (key) => run("readonly", (s) => s.get(key)).catch(() => null);
export const saveDraft = (key, value) => run("readwrite", (s) => s.put({ ...value, savedAt: Date.now() }, key)).catch(() => {});
export const deleteDraft = (key) => run("readwrite", (s) => s.delete(key)).catch(() => {});

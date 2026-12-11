"use client";
// Zona para cargar una imagen pegándola (Ctrl+V o clic derecho → Pegar),
// arrastrándola o con el botón "Pegar imagen". Convierte formatos raros a WebP.
import { useEffect, useRef, useState } from "react";

const OK_TYPES = ["image/jpeg", "image/png", "image/webp", "image/jpg", "image/avif"];

/** Si el navegador puede leer la imagen pero el formato no es de los permitidos, la pasa a WebP. */
export async function normalizeImageFile(file) {
  if (!file) return null;
  if (OK_TYPES.includes(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    canvas.getContext("2d").drawImage(bmp, 0, 0);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/webp", 0.92));
    if (!blob) return null;
    return new File([blob], "imagen.webp", { type: "image/webp" });
  } catch {
    return null;
  }
}

async function fileFromDataTransfer(dt) {
  if (!dt) return null;
  for (const item of dt.items || []) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  }
  for (const f of dt.files || []) if (f.type.startsWith("image/")) return f;
  // Imagen arrastrada desde otra página: viene como link
  const url = dt.getData?.("text/uri-list") || dt.getData?.("text/plain");
  if (url && /^https?:\/\//i.test(url.trim())) {
    try {
      const res = await fetch(url.trim());
      const blob = await res.blob();
      if (blob.type.startsWith("image/")) return new File([blob], "imagen", { type: blob.type });
    } catch {
      throw new Error("Esa página no deja copiar la imagen. Guardala en tu compu y arrastrá el archivo, o usá clic derecho → Copiar imagen.");
    }
  }
  return null;
}

export default function ImagePasteDrop({ onFile, disabled = false, className = "" }) {
  const [over, setOver] = useState(false);
  const [msg, setMsg] = useState("");
  const boxRef = useRef(null);

  async function deliver(raw) {
    if (!raw) {
      setMsg("No encontré una imagen. Copiá una con clic derecho → Copiar imagen.");
      return;
    }
    const f = await normalizeImageFile(raw);
    if (!f) {
      setMsg("No pude leer esa imagen. Probá con JPG o PNG.");
      return;
    }
    setMsg("");
    onFile?.(f);
  }

  // Ctrl+V en cualquier parte de la página (si no estás escribiendo en un campo)
  useEffect(() => {
    if (disabled) return;
    const onPaste = async (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      const inField = ["input", "textarea", "select"].includes(tag) && e.target !== boxRef.current;
      const hasImage = [...(e.clipboardData?.items || [])].some((i) => i.type.startsWith("image/"));
      if (inField && !hasImage) return;
      if (!hasImage && e.target !== boxRef.current) return;
      e.preventDefault();
      try {
        await deliver(await fileFromDataTransfer(e.clipboardData));
      } catch (err) {
        setMsg(err.message);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  async function pasteButton() {
    try {
      if (!navigator.clipboard?.read) throw new Error("Tu navegador no deja leer el portapapeles con un botón. Usá Ctrl+V.");
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith("image/"));
        if (type) return deliver(new File([await it.getType(type)], "imagen", { type }));
      }
      setMsg("No hay ninguna imagen copiada. Hacé clic derecho sobre una imagen → Copiar imagen.");
    } catch (e) {
      setMsg(e?.message?.includes("permission") || e?.name === "NotAllowedError" ? "Permití el acceso al portapapeles o usá Ctrl+V." : e.message);
    }
  }

  return (
    <div className={className}>
      <div
        ref={boxRef}
        // contentEditable hace que el clic derecho muestre "Pegar"
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={(e) => {
          e.currentTarget.textContent = "";
        }}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) && e.key.length === 1) e.preventDefault();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setOver(false);
          try {
            await deliver(await fileFromDataTransfer(e.dataTransfer));
          } catch (err) {
            setMsg(err.message);
          }
        }}
        className={`flex min-h-[96px] cursor-text flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-4 text-center text-sm outline-none transition caret-transparent ${
          over ? "border-orange-400 bg-orange-500/10 text-orange-100" : "border-gray-600 bg-gray-800/40 text-gray-300 focus:border-orange-400"
        } ${disabled ? "opacity-50 pointer-events-none" : ""}`}
        aria-label="Pegá o arrastrá una imagen acá"
      >
        <span contentEditable={false} className="pointer-events-none select-none">
          <span className="block text-2xl">🖼️</span>
          <b>Arrastrá una imagen acá</b> o pegala
          <span className="block text-xs text-gray-400 mt-0.5">Ctrl+V · clic derecho → Pegar</span>
        </span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={pasteButton}
          disabled={disabled}
          className="rounded-lg border border-gray-600 bg-gray-700/40 px-3 py-1.5 text-xs hover:bg-gray-700/70 disabled:opacity-50"
        >
          📋 Pegar imagen copiada
        </button>
        {msg && <span className="text-xs text-amber-300">{msg}</span>}
      </div>
    </div>
  );
}

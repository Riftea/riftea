// Títulos con estilo parejo: primera letra de cada palabra en mayúscula ("Cuaderno de Actividades: Los Animales").
// Respeta lo que ya trae mayúsculas en el medio (PS4, iPhone, USB) y deja en minúscula los conectores cortos.
const MINOR = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "o", "u", "a", "al", "en", "con", "para", "por", "sin", "un", "una", "que"]);

function capWord(w) {
  const i = w.search(/\p{L}/u);
  if (i < 0) return w;
  return w.slice(0, i) + w.charAt(i).toLocaleUpperCase("es-AR") + w.slice(i + 1);
}

export function titleCase(input) {
  const str = String(input ?? "").replace(/\s+/g, " ").trim();
  if (!str) return str;
  let startOfPhrase = true;
  return str
    .split(" ")
    .map((w) => {
      const letters = w.replace(/[^\p{L}\p{N}]/gu, "");
      const out = (() => {
        // Ya tiene mayúsculas después de la primera letra (PS4, iPhone) o números con letras: se deja igual
        if (/\p{L}/u.test(letters.slice(1)) && /\p{Lu}/u.test(letters.slice(1))) return w;
        // Con números (x10, 4K, 2x1): se deja como se escribió
        if (/\d/.test(w)) return w;
        const lower = w.toLocaleLowerCase("es-AR");
        if (!startOfPhrase && MINOR.has(letters.toLocaleLowerCase("es-AR"))) return lower;
        return capWord(lower);
      })();
      startOfPhrase = /[:.!?¿¡–—-]$/.test(w);
      return out;
    })
    .join(" ");
}

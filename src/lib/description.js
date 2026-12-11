// Limpia líneas automáticas viejas que se repetían en la descripción ("• Categoría: X").
// La categoría ya se guarda aparte (prizeCategory) y se muestra una sola vez.
export function stripAutoLines(text = "") {
  return String(text || "")
    .split(/\r?\n/)
    .filter((l) => !/^\s*•\s*Categor[ií]a\s*:/i.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

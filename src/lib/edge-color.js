// Color del borde de una imagen (mediana de los píxeles del contorno).
// Sirve para rellenar el espacio que sobra alrededor de una foto con su mismo fondo,
// así no se ve "una foto pegada" dentro de un recuadro de otro color.
export function edgeColorOf(img) {
  const S = 32;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, S, S);
  const d = ctx.getImageData(0, 0, S, S).data; // tira error si la imagen no permite leerse (CORS)
  const r = [], g = [], b = [], a = [];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (x > 1 && x < S - 2 && y > 1 && y < S - 2) continue;
      const i = (y * S + x) * 4;
      r.push(d[i]); g.push(d[i + 1]); b.push(d[i + 2]); a.push(d[i + 3]);
    }
  }
  const med = (arr) => arr.sort((m, n) => m - n)[arr.length >> 1];
  if (med(a) < 200) return null; // borde transparente: no hay un color claro
  // Si el borde es muy variado (foto que llega al borde), no inventamos un color
  const spread = (arr) => { const s = [...arr].sort((m, n) => m - n); return s[Math.floor(s.length * 0.85)] - s[Math.floor(s.length * 0.15)]; };
  if (spread(r) > 40 || spread(g) > 40 || spread(b) > 40) return null;
  return `rgb(${med(r)}, ${med(g)}, ${med(b)})`;
}

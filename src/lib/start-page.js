// Página de inicio propia: secciones que se pueden elegir para abrir directo al entrar a Riftea.
// Archivo sin dependencias de servidor (se usa también en el navegador).
export const START_PAGES = [
  { path: "/marketplace", label: "Marketplace" },
  { path: "/sorteos", label: "Sorteos" },
  { path: "/mis-tickets", label: "Mis tickets" },
  { path: "/mis-compras", label: "Mis compras" },
  { path: "/sobres", label: "Mis sobres" },
  { path: "/albumes", label: "Álbumes" },
  { path: "/premios", label: "Mis premios" },
  { path: "/ventas", label: "Mis ventas" },
  { path: "/admin", label: "Panel de admin" },
];

export const startPageLabel = (p) => START_PAGES.find((x) => x.path === p)?.label || null;
export const isStartPage = (p) => START_PAGES.some((x) => x.path === p);

/** Sección a la que pertenece una ruta ("/mis-tickets/abc" → "/mis-tickets"), o null. */
export function sectionOf(pathname = "") {
  const hit = START_PAGES.find((x) => pathname === x.path || pathname.startsWith(`${x.path}/`));
  return hit ? hit.path : null;
}

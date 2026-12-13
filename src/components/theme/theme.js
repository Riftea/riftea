// Tema claro / oscuro / según el sistema. Se guarda en este navegador.
export const THEME_KEY = "riftea:tema";
export const DEFAULT_THEME = "oscuro"; // "claro" | "oscuro" | "sistema"

// Corre antes de pintar la página para que no haya parpadeo de tema.
export const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_KEY}")||"${DEFAULT_THEME}";var d=t==="oscuro"||(t==="sistema"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){document.documentElement.classList.add("dark");}})();`;

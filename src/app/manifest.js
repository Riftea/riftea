// Ícono y datos para "Agregar a la pantalla de inicio" / instalar como app
export default function manifest() {
  return {
    name: "Riftea",
    short_name: "Riftea",
    description: "Contenido digital que suma tickets para sorteos verificables.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

// Título, descripción e imagen de cada contenido para cuando se comparte el link
// (WhatsApp, Facebook, X, Telegram...). La imagen sale de ./opengraph-image.js.
import { getProductShareData, money } from "@/lib/product-share";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const p = await getProductShareData(id);
  if (!p) return {};
  const title = `${p.kind}: ${p.title}`;
  const extra = ""; // los tickets de regalo son sorpresa: no se anuncian al compartir
  const base = p.description ? p.description.slice(0, 120) + (p.description.length > 120 ? "…" : "") : "Descargalo al instante en Riftea.";
  const description = `${money(p.price)}${extra}. ${base}`;
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Riftea", locale: "es_AR" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function ProductLayout({ children }) {
  return children;
}

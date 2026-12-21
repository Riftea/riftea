// Título, descripción e imagen de cada contenido para cuando se comparte el link
// (WhatsApp, Facebook, X, Telegram...). La imagen sale de ./og/route.js.
import { getProductShareData, money } from "@/lib/product-share";
import { productOgPath } from "@/lib/og-version";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const p = await getProductShareData(id);
  if (!p) return {};
  const title = `${p.kind}: ${p.title}`;
  const extra = ""; // los tickets de regalo son sorpresa: no se anuncian al compartir
  const base = p.description ? p.description.slice(0, 120) + (p.description.length > 120 ? "…" : "") : "Descargalo al instante en Riftea.";
  const description = `${money(p.price)}${extra}. ${base}`;
  const image = { url: productOgPath(id, p.coverUrl), width: 1200, height: 630, type: "image/jpeg", alt: p.title };
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Riftea", locale: "es_AR", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default function ProductLayout({ children }) {
  return children;
}

// Si alguien comparte el link de /jugar, la vista previa muestra la misma tarjeta del juego (portada, precio).
import { getProductShareData, money } from "@/lib/product-share";
import { productOgPath } from "@/lib/og-version";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const p = await getProductShareData(id);
  if (!p) return {};
  const title = `${p.kind}: ${p.title}`;
  const description = `${money(p.price)}. ${p.description ? p.description.slice(0, 120) : "Jugalo en Riftea."}`;
  const image = { url: productOgPath(id, p.coverUrl), width: 1200, height: 630, type: "image/jpeg" };
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Riftea", locale: "es_AR", images: [image], url: `/marketplace/${id}` },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default function JugarLayout({ children }) {
  return children;
}

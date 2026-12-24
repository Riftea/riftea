// Título, descripción e imagen de cada sorteo para cuando se comparte el link
// (WhatsApp, Facebook, X, Telegram...). La imagen sale de ./opengraph-image.js.
import { getRaffleShareData, money } from "@/lib/raffle-share";
import { raffleOgPath } from "@/lib/og-version";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const r = await getRaffleShareData(id);
  if (!r) return {};

  // Corto y claro: el título y cuánto vale (la imagen dice el resto)
  const title = r.finished ? `${r.title} · Sorteo terminado` : `🎁 Sorteo: ${r.title}`;
  const description = r.finished
    ? "Mirá quién ganó en Riftea."
    : r.prizeValue
    ? `Vale ${money(r.prizeValue)}. Participá en Riftea.`
    : "Participá en Riftea.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "Riftea",
      locale: "es_AR",
      images: [{ url: raffleOgPath(id, r.imageUrl), width: 1200, height: 630, type: "image/jpeg", alt: r.title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [raffleOgPath(id, r.imageUrl)] },
  };
}

export default function RaffleLayout({ children }) {
  return children;
}

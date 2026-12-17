// Título, descripción e imagen de cada sorteo para cuando se comparte el link
// (WhatsApp, Facebook, X, Telegram...). La imagen sale de ./opengraph-image.js.
import { getRaffleShareData, money } from "@/lib/raffle-share";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const r = await getRaffleShareData(id);
  if (!r) return {};

  const title = r.finished ? `${r.title} · Sorteo finalizado` : `Sorteo: ${r.title}`;
  const parts = [];
  if (r.prizeValue) parts.push(`Premio valuado en ${money(r.prizeValue)}`);
  if (!r.finished && r.max > 0) parts.push(`quedan ${r.left} lugares`);
  const description = r.finished
    ? "Mirá el resultado: el ganador sale con azar público y verificable."
    : `${parts.join(" · ")}. Participá con tus tickets en Riftea.`;

  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Riftea", locale: "es_AR" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function RaffleLayout({ children }) {
  return children;
}

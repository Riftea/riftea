// Título y descripción del perfil cuando se comparte el link (WhatsApp, Facebook, X...).
import prisma from "@/lib/prisma";
import { publicName, PUBLIC_USER_SELECT } from "@/lib/public-user";

export async function generateMetadata({ params }) {
  const { id } = await params;
  if (!id || typeof id !== "string" || id.length > 64) return {};
  try {
    const u = await prisma.user.findUnique({ where: { id }, select: PUBLIC_USER_SELECT });
    if (!u) return {};
    const name = publicName(u);
    const title = `${name} en Riftea`;
    const description = `Mirá el perfil de ${name} y explorá todo el contenido que ofrece: juegos, ebooks y más.`;
    const images = u.image ? [{ url: u.image, alt: name }] : undefined;
    return {
      title,
      description,
      openGraph: { title, description, type: "profile", siteName: "Riftea", locale: "es_AR", ...(images ? { images } : {}) },
      twitter: { card: "summary", title, description },
    };
  } catch {
    return {};
  }
}

export default function TiendaLayout({ children }) {
  return children;
}

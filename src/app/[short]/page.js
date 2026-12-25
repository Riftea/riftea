// riftea.com/<nombre>: atajo con nombre (ej. /ludo) → la página. Conserva ?ref= y demás.
// Si el atajo tiene tarjeta propia (flyer), se muestra esa al compartir y después se redirige.
import { notFound, redirect } from "next/navigation";
import { getMeta, resolveNamed } from "@/lib/short-links.server";
import Go from "./Go";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { short } = await params;
  const meta = await getMeta(short);
  if (!meta) return {};
  const image = { url: `/${short}/og?v=${meta.v || ""}`, alt: meta.title || "Riftea" };
  const title = meta.title || "Riftea";
  const description = meta.description || "";
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Riftea", locale: "es_AR", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default async function ShortNamed({ params, searchParams }) {
  const { short } = await params;
  const slug = String(short || "").toLowerCase();
  const target = await resolveNamed(slug);
  if (!target) notFound();
  if (await getMeta(slug)) return <Go to={target} />;
  const qs = new URLSearchParams(await searchParams).toString();
  redirect(qs ? `${target}?${qs}` : target);
}

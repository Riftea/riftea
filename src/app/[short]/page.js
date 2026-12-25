// riftea.com/<nombre>: atajo con nombre (ej. /ludo) → la página del juego. Conserva ?ref= y demás.
import { notFound, redirect } from "next/navigation";
import { resolveNamed } from "@/lib/short-links.server";

export const dynamic = "force-dynamic";

export default async function ShortNamed({ params, searchParams }) {
  const { short } = await params;
  const target = await resolveNamed(String(short || "").toLowerCase());
  if (!target) notFound();
  const qs = new URLSearchParams(await searchParams).toString();
  redirect(qs ? `${target}?${qs}` : target);
}

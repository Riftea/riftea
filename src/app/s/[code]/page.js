// riftea.com/s/<código>: link corto automático → la página original. Conserva ?ref= y demás.
import { notFound, redirect } from "next/navigation";
import { resolveCode } from "@/lib/short-links.server";

export const dynamic = "force-dynamic";

export default async function ShortCode({ params, searchParams }) {
  const { code } = await params;
  const target = await resolveCode(String(code || "").toLowerCase());
  if (!target) notFound();
  const qs = new URLSearchParams(await searchParams).toString();
  redirect(qs ? `${target}?${qs}` : target);
}

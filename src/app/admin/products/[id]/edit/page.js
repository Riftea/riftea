// El editor viejo quedó desactualizado (tipos, categoría, edad): se edita en Publicar contenido.
import { redirect } from "next/navigation";

export default async function EditProductRedirect({ params }) {
  const { id } = await params;
  redirect(`/ventas/publicar?id=${encodeURIComponent(id)}`);
}

// El formulario viejo de productos se reemplazó por /ventas/publicar
// (tapa y fotos con soltar, Ctrl+V y encuadre; archivo o link externo).
import { redirect } from "next/navigation";

export default function NewProductRedirect() {
  redirect("/ventas/publicar");
}

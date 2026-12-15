// La página se llama ahora "Ayuda": los links viejos (y las notificaciones guardadas) siguen andando
import { redirect } from "next/navigation";

export default function SoporteRedirect() {
  redirect("/ayuda");
}

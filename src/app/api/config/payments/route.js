export const dynamic = "force-dynamic";
// GET → cómo se paga en Riftea ahora (para el carrito y "Comprar ahora")
import { checkoutMethod } from "@/services/transfer.service";

export async function GET() {
  return Response.json({ method: checkoutMethod() }, { headers: { "Cache-Control": "no-store" } });
}

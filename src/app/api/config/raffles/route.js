export const runtime = "nodejs";
// src/app/api/config/raffles/route.js
// Configuración pública de precios (única fuente: variables RAFFLES_* del servidor).
import { NextResponse } from "next/server";
import { TICKET_PRICE, POT_CONTRIBUTION_PER_TICKET, BOUGHT_TICKET_PRICE } from "@/lib/ticket.server";
import { walletConfig } from "@/services/wallet.service";

export async function GET() {
  return NextResponse.json({
    ticketPrice: TICKET_PRICE,
    potContributionPerTicket: POT_CONTRIBUTION_PER_TICKET,
    // Contenido digital: cada este monto de compra regala 1 ticket (= 5 chances)
    boughtTicketPrice: BOUGHT_TICKET_PRICE,
    // Qué parte de cada venta de contenido le queda al vendedor (para "¿cuánto querés recibir?")
    sellerSharePercent: walletConfig().sellerSharePercent,
  });
}

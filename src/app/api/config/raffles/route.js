export const runtime = "nodejs";
// src/app/api/config/raffles/route.js
// Configuración pública de precios (única fuente: variables RAFFLES_* del servidor).
import { NextResponse } from "next/server";
import { TICKET_PRICE, POT_CONTRIBUTION_PER_TICKET } from "@/lib/ticket.server";

export async function GET() {
  return NextResponse.json({
    ticketPrice: TICKET_PRICE,
    potContributionPerTicket: POT_CONTRIBUTION_PER_TICKET,
  });
}

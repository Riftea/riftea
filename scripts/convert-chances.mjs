#!/usr/bin/env node
// Conversión única a CHANCES: cada ticket existente pasa a ser un ticket de 5 chances.
//
//   node scripts/convert-chances.mjs           → solo muestra qué haría (no cambia nada)
//   node scripts/convert-chances.mjs --apply   → aplica los cambios
//
// Necesita DATABASE_URL y TICKET_SECRET (el mismo secreto que usa la página en ese entorno).
// Es idempotente: se puede volver a correr y no duplica nada.
//
// Qué hace:
//  1) Sorteos vivos (DRAFT, PUBLISHED, ACTIVE): cupo ×5, mínimo/sugerido ×5, aporte al pozo ÷5
//     y actualiza el texto de reglas en la descripción. Los READY_TO_DRAW (a punto de sortearse)
//     y los terminados NO se tocan.
//     Códigos amigo: aporte al premio ÷5 (pasa a ser por chance).
//     Se marca en audit_logs para no repetirlo.
//  2) Cada ticket sin agrupar (bundle_code vacío) queda como chance 1 de su ticket y se crean
//     las chances 2 a 5 con el mismo dueño y estado. Si la chance 1 está jugando en un sorteo
//     vivo, las 4 nuevas también entran a ese sorteo (participaciones nuevas).
//     En sorteos ya terminados, las 4 nuevas quedan como usadas en ese sorteo, sin participación.
import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";

const APPLY = process.argv.includes("--apply");
const CHANCES = 5;
const MARK = "chances_conversion_v1";
const LIVE = ["DRAFT", "PUBLISHED", "ACTIVE"];

const SECRET = process.env.TICKET_SECRET;
if (!SECRET) {
  console.error("Falta TICKET_SECRET (tiene que ser el mismo que usa la página en ese entorno).");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL.");
  process.exit(1);
}

const prisma = new PrismaClient();

// Igual que src/lib/crypto.js (generateDisplayCode + createTicketHMAC)
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const take = (n) => Array.from(crypto.randomFillSync(new Uint8Array(n))).map((b) => ALPHABET[b % ALPHABET.length]).join("");
const displayCode = () => `TK-${take(3)}-${take(4)}`;
const hmac = (uuid, userId, ts, code) => crypto.createHmac("sha256", SECRET).update(`${uuid}|${userId}|${ts}|${code}`).digest("hex");

function convertRulesText(desc) {
  if (!desc) return desc;
  return String(desc)
    .replace(/Mínimo de tickets por participante:\s*(\d+)/gi, (_, n) => `Mínimo de chances por participante: ${Number(n) * CHANCES}`)
    .replace(/al menos (\d+)\s*ticket\(s\)\./gi, (_, n) => `al menos ${Number(n) * CHANCES} chance(s).`)
    .replace(/debe comprar al menos/gi, "debe usar al menos");
}

async function convertRaffles() {
  const done = await prisma.auditLog.findFirst({ where: { action: MARK }, select: { id: true } });
  if (done) {
    console.log("• Sorteos y códigos amigo: ya convertidos antes (se saltea).");
    return;
  }
  const raffles = await prisma.raffle.findMany({
    where: { status: { in: LIVE } },
    select: { id: true, title: true, maxParticipants: true, minTicketsPerParticipant: true, potContributionPerTicket: true, description: true },
  });
  const promos = await prisma.promoCode.findMany({ select: { id: true, code: true, potPerTicket: true } }).catch(() => []);
  const skipped = await prisma.raffle.count({ where: { status: "READY_TO_DRAW" } });

  console.log(`• Sorteos vivos a convertir: ${raffles.length}`);
  for (const r of raffles) {
    console.log(`   - ${r.title}: cupo ${r.maxParticipants} → ${r.maxParticipants * CHANCES}` +
      (r.minTicketsPerParticipant ? `, sugerido ${r.minTicketsPerParticipant} → ${r.minTicketsPerParticipant * CHANCES}` : "") +
      (r.potContributionPerTicket ? `, aporte ${r.potContributionPerTicket} → ${Math.round(r.potContributionPerTicket / CHANCES)}` : ""));
  }
  if (skipped) console.log(`   ⚠ ${skipped} sorteo(s) a punto de sortearse (READY_TO_DRAW) NO se tocan.`);
  console.log(`• Códigos amigo a convertir: ${promos.length}`);

  if (!APPLY) return;
  await prisma.$transaction(async (tx) => {
    for (const r of raffles) {
      await tx.raffle.update({
        where: { id: r.id },
        data: {
          maxParticipants: r.maxParticipants * CHANCES,
          ...(r.minTicketsPerParticipant ? { minTicketsPerParticipant: r.minTicketsPerParticipant * CHANCES } : {}),
          ...(r.potContributionPerTicket ? { potContributionPerTicket: Math.max(1, Math.round(r.potContributionPerTicket / CHANCES)) } : {}),
          description: convertRulesText(r.description),
        },
      });
    }
    for (const p of promos) {
      await tx.promoCode.update({ where: { id: p.id }, data: { potPerTicket: Math.max(1, Math.round(p.potPerTicket / CHANCES)) } });
    }
    await tx.auditLog.create({
      data: { action: MARK, targetType: "system", newValues: { raffles: raffles.length, promos: promos.length, at: new Date().toISOString() } },
    });
  });
  console.log("  ✔ Sorteos y códigos amigo convertidos.");
}

async function convertTickets() {
  const pending = await prisma.ticket.findMany({
    where: { bundleCode: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, code: true, userId: true, purchaseId: true, raffleId: true, status: true, metodoPago: true,
      isUsed: true, createdAt: true,
      raffle: { select: { status: true } },
      participation: { select: { id: true, isActive: true, createdAt: true } },
    },
  });

  let newChances = 0;
  let newParts = 0;
  for (const t of pending) {
    if (t.status === "DELETED") continue;
    newChances += CHANCES - 1;
    if (t.participation?.isActive && t.raffle && LIVE.includes(String(t.raffle.status))) newParts += CHANCES - 1;
  }
  console.log(`• Tickets sin agrupar: ${pending.length} → chances nuevas: ${newChances}, participaciones nuevas: ${newParts}`);
  if (!APPLY) return;

  let n = 0;
  for (const t of pending) {
    await prisma.$transaction(async (tx) => {
      // Releer dentro de la transacción: si otro proceso ya lo convirtió, no se repite
      const fresh = await tx.ticket.findUnique({ where: { id: t.id }, select: { bundleCode: true } });
      if (fresh?.bundleCode) return;
      await tx.ticket.update({ where: { id: t.id }, data: { bundleCode: t.code, chanceIndex: 1 } });
      if (t.status === "DELETED") return;

      const liveParticipation = t.participation?.isActive && t.raffle && LIVE.includes(String(t.raffle.status));
      for (let i = 2; i <= CHANCES; i++) {
        const uuid = crypto.randomUUID();
        const code = displayCode();
        const generatedAt = new Date();
        const created = await tx.ticket.create({
          data: {
            uuid, code, hash: hmac(uuid, t.userId, generatedAt.getTime(), code), generatedAt,
            userId: t.userId, purchaseId: t.purchaseId, raffleId: t.raffleId, status: t.status,
            metodoPago: t.metodoPago, isUsed: t.isUsed, isWinner: false,
            bundleCode: t.code, chanceIndex: i,
          },
          select: { id: true },
        });
        if (liveParticipation) {
          await tx.participation.create({
            data: {
              raffleId: t.raffleId, ticketId: created.id, isActive: true,
              createdAt: new Date(new Date(t.participation.createdAt).getTime() + i),
            },
          });
        }
      }
    });
    n++;
    if (n % 50 === 0) console.log(`  … ${n}/${pending.length}`);
  }
  console.log(`  ✔ ${n} ticket(s) convertidos a 5 chances.`);
}

try {
  console.log(APPLY ? "== APLICANDO conversión a chances ==" : "== PRUEBA (no cambia nada). Para aplicar: --apply ==");
  await convertRaffles();
  await convertTickets();
  console.log("Listo.");
} catch (e) {
  console.error("❌ Error:", e?.message || e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

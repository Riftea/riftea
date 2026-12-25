export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// GET /api/play/:productId → el código del juego (.html) para correrlo dentro de Riftea.
// Solo para quien lo compró (o se lo regalaron), el vendedor o un admin.
// Excepción: ?duel=CODIGO → un amigo invitado a un duelo online puede abrir el juego para esa partida.
// Si la sala es para invitados sin cuenta (state.open), alcanza con el link: no hace falta iniciar sesión.
// La página lo carga en un iframe aislado (sandbox sin acceso a la cuenta ni a las cookies).
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { readPrivateFile, privateFileInfo, signedUrl } from "@/lib/private-storage";
import { ACCESS_STATUSES } from "@/lib/purchase-access";
import { isGamePath } from "@/lib/product-catalog";
import { inviteMs } from "@/lib/duel";
import { isRoomPlayer } from "@/lib/duel-room";

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id || null;
  const code = String(new URL(req.url).searchParams.get("duel") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  const needLogin = () => NextResponse.json({ ok: false, error: "Iniciá sesión para jugar" }, { status: 401 });
  if (!userId && code.length !== 4) return needLogin();

  const id = String((await params)?.id || "");
  const product = await prisma.product.findUnique({
    where: { id },
    select: { id: true, title: true, type: true, filePath: true, sellerId: true },
  });
  if (!product) return NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });
  if (String(product.type || "").toUpperCase() !== "GAME" || !isGamePath(product.filePath)) {
    return NextResponse.json({ ok: false, error: "Este contenido no es un juego" }, { status: 400 });
  }

  const role = String(session?.user?.role || "").toUpperCase();
  let allowed = !!userId && (product.sellerId === userId || role === "ADMIN" || role === "SUPERADMIN");
  if (!allowed && userId) {
    const bought = await prisma.purchaseItem.findFirst({
      where: { productId: id, purchase: { userId, status: { in: ACCESS_STATUSES } } },
      select: { id: true },
    });
    allowed = !!bought;
  }
  let duelGuest = false;
  let openRoom = false; // sala para invitados sin cuenta
  if (!allowed) {
    if (code.length === 4) {
      const m = await prisma.duelMatch.findUnique({
        where: { code },
        select: { productId: true, hostId: true, guestId: true, status: true, createdAt: true, state: true },
      });
      const open = m && m.productId === id && m.hostId !== userId;
      const invited = open && m.status === "waiting" && !m.guestId && Date.now() - new Date(m.createdAt).getTime() <= inviteMs(m.state);
      // Ya había entrado con su cuenta: puede volver a esa partida (salas entre celus: hasta un día después)
      const joined = (open && !!userId && m.guestId === userId && m.status === "playing") || (open && isRoomPlayer(m, id, userId));
      openRoom = !!open && m.state?.open === true;
      if (!userId && !openRoom) return needLogin(); // los demás duelos piden cuenta, como siempre
      duelGuest = !!(invited || joined);
      allowed = duelGuest;
    }
  }
  if (!allowed && openRoom) return NextResponse.json({ ok: false, expired: true, error: "Esta invitación ya venció. Pedile a tu amigo un link nuevo." }, { status: 410 });
  if (!allowed) return NextResponse.json({ ok: false, error: "Este juego es para quienes lo compraron" }, { status: 403 });

  // Juegos grandes (con imágenes y música adentro): Vercel no deja devolver más de ~4,5 MB desde el servidor,
  // así que en vez del código se manda un enlace firmado y corto para que el navegador lo baje directo.
  const info = await privateFileInfo(product.filePath).catch(() => null);
  // Máximo para un juego: 15 MB (más que eso tarda demasiado en bajar en el celu)
  const GAME_MAX = 15_000_000;
  if (info && info.size > GAME_MAX) return NextResponse.json({ ok: false, error: "Este juego pesa más de 15 MB y no se puede abrir" }, { status: 413 });
  if (info && info.size > 4_000_000) {
    const url = await signedUrl(product.filePath, 300).catch(() => null);
    if (!url) return NextResponse.json({ ok: false, error: "No se pudo abrir el juego" }, { status: 502 });
    return NextResponse.json({ ok: true, title: product.title, url, duelGuest }, { headers: { "Cache-Control": "no-store" } });
  }

  const buf = await readPrivateFile(product.filePath);
  if (!buf) return NextResponse.json({ ok: false, error: "No se pudo abrir el juego" }, { status: 502 });

  return NextResponse.json(
    { ok: true, title: product.title, html: buf.toString("utf8"), duelGuest },
    { headers: { "Cache-Control": "no-store" } }
  );
}

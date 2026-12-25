// Salas de juegos que se conectan entre los celus (Rift Naval, Ludo Burbuja, Rift Tejo).
// Riftea no ve la partida: solo sabe quién creó la sala y quién entró con el link. Con eso puede
// avisar ("entró tu amigo", "te están esperando", "ganaste") y dejar que el invitado gane sobres.
export const ROOM_MS = 24 * 60 * 60 * 1000; // la partida se puede retomar hasta un día después
export const TURN_EVERY_MS = 5 * 60 * 1000; // como mucho un "te están esperando" cada 5 minutos por persona
export const MAX_PLAYERS = 8;

export const cleanCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
export const roomPlayers = (m) => (Array.isArray(m?.state?.players) ? m.state.players : []);
export const roomAlive = (m, productId, now = Date.now()) =>
  !!m && m.productId === productId && m.state?.open === true && now - new Date(m.createdAt).getTime() < ROOM_MS;
/** ¿Esta persona entró a la sala con su cuenta (como invitado) y la sala sigue vigente? */
export const isRoomPlayer = (m, productId, userId, now = Date.now()) =>
  !!userId && roomAlive(m, productId, now) && roomPlayers(m).includes(userId);

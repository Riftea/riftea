// Estados de compra que dan acceso al contenido.
// "gift" = acceso regalado por el superadmin: desbloquea el contenido pero NO es una venta
// (no suma a las ganancias del creador, ni a estadísticas, ni da tickets).
export const ACCESS_STATUSES = ["approved", "paid", "gift"];
export const GIFT_STATUS = "gift";

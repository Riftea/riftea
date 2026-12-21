// Comprobantes de transferencia: imagen privada (tiene datos bancarios) + registro en audit_logs.
// No hace falta tabla nueva: action "transfer_receipt", targetId = id de la compra, newValues.path = archivo.
import prisma from "@/lib/prisma";

export const RECEIPT_ACTION = "transfer_receipt";
export const MAX_RECEIPTS = 3;

export async function receiptsFor(purchaseId) {
  const rows = await prisma.auditLog.findMany({
    where: { action: RECEIPT_ACTION, targetType: "purchase", targetId: purchaseId },
    orderBy: { createdAt: "asc" },
    select: { id: true, newValues: true, createdAt: true },
  });
  return rows.map((r) => ({ id: r.id, path: r.newValues?.path, createdAt: r.createdAt })).filter((r) => r.path);
}

export async function receiptCounts(purchaseIds) {
  if (!purchaseIds.length) return new Map();
  const g = await prisma.auditLog.groupBy({
    by: ["targetId"],
    where: { action: RECEIPT_ACTION, targetType: "purchase", targetId: { in: purchaseIds } },
    _count: { _all: true },
  });
  return new Map(g.map((x) => [x.targetId, x._count._all]));
}

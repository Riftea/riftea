-- Saldo de referidos: canjes y retiros (aditiva)
CREATE TABLE "wallet_moves" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DONE',
    "ticket_id" TEXT,
    "payout_account" TEXT,
    "note" TEXT,
    "resolved_by_id" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "wallet_moves_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "wallet_moves_user_id_created_at_idx" ON "wallet_moves"("user_id", "created_at");
CREATE INDEX "wallet_moves_kind_status_idx" ON "wallet_moves"("kind", "status");

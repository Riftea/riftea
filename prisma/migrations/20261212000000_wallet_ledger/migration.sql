-- Billetera unificada: créditos (referidos, ventas, premios) con espera y doble firma (aditiva)
ALTER TABLE "wallet_moves" ADD COLUMN "available_at" TIMESTAMP(3);
ALTER TABLE "wallet_moves" ADD COLUMN "source_id" TEXT;
ALTER TABLE "wallet_moves" ADD COLUMN "approved_by_id" TEXT;
ALTER TABLE "wallet_moves" ADD COLUMN "approved_at" TIMESTAMP(3);
CREATE UNIQUE INDEX "wallet_moves_kind_source_id_user_id_key" ON "wallet_moves"("kind", "source_id", "user_id");

ALTER TABLE "users" ADD COLUMN "payout_updated_at" TIMESTAMP(3);

-- Pasar las comisiones de referidos ya ganadas al libro de movimientos
INSERT INTO "wallet_moves" ("id", "user_id", "kind", "amount_cents", "status", "available_at", "source_id", "created_at")
SELECT 'ref_' || p."id", p."referrer_id", 'REFERRAL', p."referral_amount", 'DONE',
       p."created_at" + INTERVAL '15 days', p."id", p."created_at"
FROM "purchases" p
WHERE p."referrer_id" IS NOT NULL AND p."referral_status" IN ('EARNED', 'PAID') AND p."referral_amount" > 0
ON CONFLICT DO NOTHING;

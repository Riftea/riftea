-- Entrega del premio con palabra clave y liberación del cobro al organizador
ALTER TABLE "raffles" ADD COLUMN "payout_status" TEXT;
ALTER TABLE "raffles" ADD COLUMN "payout_released_at" TIMESTAMP(3);

CREATE TABLE "prize_claims" (
    "id" TEXT NOT NULL,
    "raffle_id" TEXT NOT NULL,
    "participation_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OFFERED',
    "offered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claim_deadline" TIMESTAMP(3) NOT NULL,
    "claimed_at" TIMESTAMP(3),
    "keyword" TEXT,
    "keyword_attempts" INTEGER NOT NULL DEFAULT 0,
    "delivered_at" TIMESTAMP(3),
    "expired_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prize_claims_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "prize_claims_participation_id_key" ON "prize_claims"("participation_id");
CREATE INDEX "prize_claims_raffle_id_idx" ON "prize_claims"("raffle_id");
CREATE INDEX "prize_claims_user_id_idx" ON "prize_claims"("user_id");
CREATE INDEX "prize_claims_status_claim_deadline_idx" ON "prize_claims"("status", "claim_deadline");

ALTER TABLE "prize_claims" ADD CONSTRAINT "prize_claims_raffle_id_fkey" FOREIGN KEY ("raffle_id") REFERENCES "raffles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

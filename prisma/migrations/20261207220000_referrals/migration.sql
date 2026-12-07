-- Referidos: código por usuario y comisión por compra
ALTER TABLE "users" ADD COLUMN "referral_code" TEXT;
CREATE UNIQUE INDEX "users_referral_code_key" ON "users"("referral_code");

ALTER TABLE "purchases" ADD COLUMN "referrer_id" TEXT;
ALTER TABLE "purchases" ADD COLUMN "referral_amount" INTEGER;
ALTER TABLE "purchases" ADD COLUMN "referral_status" TEXT;
CREATE INDEX "purchases_referrer_id_idx" ON "purchases"("referrer_id");

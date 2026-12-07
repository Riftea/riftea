-- DNI (único) y datos de cobro del usuario
ALTER TABLE "users" ADD COLUMN "dni" TEXT;
ALTER TABLE "users" ADD COLUMN "payout_account" TEXT;
ALTER TABLE "users" ADD COLUMN "payout_account_type" TEXT;
ALTER TABLE "users" ADD COLUMN "payout_holder" TEXT;
CREATE UNIQUE INDEX "users_dni_key" ON "users"("dni");

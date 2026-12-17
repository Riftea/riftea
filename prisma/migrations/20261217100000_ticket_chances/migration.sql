-- Chances: cada ticket comprado son 5 chances. Cada fila de "tickets" pasa a ser una chance,
-- agrupada con las otras 4 de su ticket por bundle_code.
-- Solo agrega columnas: la conversión de los datos existentes la hace scripts/convert-chances.mjs.
ALTER TABLE "tickets" ADD COLUMN "bundle_code" TEXT;
ALTER TABLE "tickets" ADD COLUMN "chance_index" INTEGER;
CREATE INDEX "tickets_bundle_code_idx" ON "tickets"("bundle_code");

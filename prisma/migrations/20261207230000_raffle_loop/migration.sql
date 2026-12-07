-- Sorteo en loop: series de vueltas automáticas
ALTER TABLE "raffles" ADD COLUMN "loop_total" INTEGER;
ALTER TABLE "raffles" ADD COLUMN "loop_index" INTEGER;
ALTER TABLE "raffles" ADD COLUMN "loop_parent_id" TEXT;
CREATE UNIQUE INDEX "raffles_loop_parent_id_loop_index_key" ON "raffles"("loop_parent_id", "loop_index");

-- Sorteo verificable con drand (quicknet)
ALTER TABLE "raffles" ADD COLUMN "drand_round" INTEGER;
ALTER TABLE "raffles" ADD COLUMN "drand_randomness" TEXT;
ALTER TABLE "raffles" ADD COLUMN "draw_method" TEXT;

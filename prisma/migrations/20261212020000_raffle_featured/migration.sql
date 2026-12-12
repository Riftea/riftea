-- Sorteo destacado en el inicio (aditiva)
ALTER TABLE "raffles" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;

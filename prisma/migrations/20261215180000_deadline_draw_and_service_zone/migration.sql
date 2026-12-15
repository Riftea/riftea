-- Sorteo con fecha límite que se sortea igual aunque no se complete el cupo
ALTER TABLE "raffles" ADD COLUMN "draw_at_deadline" BOOLEAN NOT NULL DEFAULT false;
-- Zona donde se presta un premio de tipo servicio (zona aproximada: centro + radio)
ALTER TABLE "raffles" ADD COLUMN "service_zone" TEXT;
ALTER TABLE "raffles" ADD COLUMN "service_lat" DOUBLE PRECISION;
ALTER TABLE "raffles" ADD COLUMN "service_lng" DOUBLE PRECISION;
ALTER TABLE "raffles" ADD COLUMN "service_radius_km" INTEGER;

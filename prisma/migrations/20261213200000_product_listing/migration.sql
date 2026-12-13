-- Contenido digital: visibilidad (público u oculto con link) y aprobación de un admin (aditiva).
-- Los productos que ya existen quedan APROBADOS y PÚBLICOS (no cambia lo que se ve hoy).
ALTER TABLE "products" ADD COLUMN "is_private" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN "listing_status" "ListingStatus" NOT NULL DEFAULT 'APPROVED';
ALTER TABLE "products" ADD COLUMN "listing_reviewed_by" TEXT;
ALTER TABLE "products" ADD COLUMN "listing_reviewed_at" TIMESTAMP(3);
ALTER TABLE "products" ADD COLUMN "listing_reason" TEXT;
CREATE INDEX "products_listing_status_is_private_idx" ON "products"("listing_status", "is_private");

-- Vidriera de contenido digital: tapa, categoría y edad (aditiva)
ALTER TABLE "products" ADD COLUMN "cover_url" TEXT;
ALTER TABLE "products" ADD COLUMN "category" TEXT;
ALTER TABLE "products" ADD COLUMN "age_range" TEXT;
CREATE INDEX "products_category_idx" ON "products"("category");

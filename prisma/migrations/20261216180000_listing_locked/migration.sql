-- "Sin listar" por la moderación: aprobado, se entra solo con link/QR y el dueño no puede volver a listarlo.
ALTER TABLE "raffles" ADD COLUMN "listing_locked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN "listing_locked" BOOLEAN NOT NULL DEFAULT false;

-- Por si algún entorno ya usó la marca vieja dentro del motivo ("[SIN_LISTAR] …"): pasarla a la columna
UPDATE "raffles"
SET "listing_locked" = true,
    "listing_reason" = NULLIF(btrim(substr("listing_reason", length('[SIN_LISTAR]') + 1)), '')
WHERE "listing_reason" LIKE '[SIN_LISTAR]%';

UPDATE "products"
SET "listing_locked" = true,
    "listing_reason" = NULLIF(btrim(substr("listing_reason", length('[SIN_LISTAR]') + 1)), '')
WHERE "listing_reason" LIKE '[SIN_LISTAR]%';

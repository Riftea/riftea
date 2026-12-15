-- Perfil privado: solo accesible por link
ALTER TABLE "users" ADD COLUMN "store_private" BOOLEAN NOT NULL DEFAULT false;

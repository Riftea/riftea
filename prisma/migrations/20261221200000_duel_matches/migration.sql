-- Duelo online de penales (Pateador de Barrio): partidas entre dos usuarios con código de invitación.
CREATE TABLE "duel_matches" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "host_id" TEXT NOT NULL,
    "guest_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "state" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "winner_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "duel_matches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "duel_matches_code_key" ON "duel_matches"("code");
CREATE INDEX "duel_matches_host_id_status_idx" ON "duel_matches"("host_id", "status");
CREATE INDEX "duel_matches_guest_id_status_idx" ON "duel_matches"("guest_id", "status");

-- Igual que el resto de las tablas: sin acceso directo desde el cliente de Supabase (solo el servidor).
ALTER TABLE "duel_matches" ENABLE ROW LEVEL SECURITY;

-- Denuncias de sorteos y mensajes de soporte (aditiva)
CREATE TABLE "reports" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'RAFFLE',
    "category" TEXT NOT NULL DEFAULT 'general',
    "subject" TEXT,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "raffle_id" TEXT,
    "user_id" TEXT,
    "contact_email" TEXT,
    "resolved_by_id" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "reports_status_created_at_idx" ON "reports"("status", "created_at");
CREATE INDEX "reports_raffle_id_idx" ON "reports"("raffle_id");

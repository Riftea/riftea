-- Sorteo en una fecha: si participa una sola persona, el organizador acepta entregarle el premio igual
ALTER TABLE "raffles" ADD COLUMN "single_participant_ok" BOOLEAN NOT NULL DEFAULT false;

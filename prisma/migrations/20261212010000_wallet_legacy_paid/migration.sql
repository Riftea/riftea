-- Comisiones de referidos que ya se habían transferido a mano (status PAID) antes del libro:
-- se registra el retiro correspondiente para que no se puedan cobrar dos veces. (aditiva)
INSERT INTO "wallet_moves" ("id", "user_id", "kind", "amount_cents", "status", "source_id", "note", "created_at", "resolved_at")
SELECT 'legacy_paid_' || p."id", p."referrer_id", 'WITHDRAW', p."referral_amount", 'PAID', p."id",
       'Transferido antes de la billetera', p."created_at", p."created_at"
FROM "purchases" p
WHERE p."referrer_id" IS NOT NULL AND p."referral_status" = 'PAID' AND p."referral_amount" > 0
ON CONFLICT DO NOTHING;

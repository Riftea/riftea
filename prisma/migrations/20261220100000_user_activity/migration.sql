-- Actividad de usuarios: última vez que entraron y días en que entraron.
ALTER TABLE "users" ADD COLUMN "last_seen_at" TIMESTAMP(3);

CREATE TABLE "user_activity" (
    "user_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "first_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hits" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "user_activity_pkey" PRIMARY KEY ("user_id", "day")
);
CREATE INDEX "user_activity_day_idx" ON "user_activity"("day");
ALTER TABLE "user_activity" ADD CONSTRAINT "user_activity_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

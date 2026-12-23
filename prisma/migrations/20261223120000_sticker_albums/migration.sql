-- Álbumes de figuritas (artistas), figuritas, figuritas de cada usuario y sobres ganados jugando.
CREATE TABLE "sticker_albums" (
    "id" TEXT NOT NULL,
    "artist_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "cover_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sticker_albums_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sticker_albums_status_idx" ON "sticker_albums"("status");
CREATE INDEX "sticker_albums_artist_id_idx" ON "sticker_albums"("artist_id");

CREATE TABLE "stickers" (
    "id" TEXT NOT NULL,
    "album_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT,
    "image_url" TEXT NOT NULL,
    "thumb_url" TEXT,
    "rarity" TEXT NOT NULL DEFAULT 'COMMON',
    CONSTRAINT "stickers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stickers_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "sticker_albums"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "stickers_album_id_number_key" ON "stickers"("album_id", "number");

CREATE TABLE "user_stickers" (
    "user_id" TEXT NOT NULL,
    "sticker_id" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "first_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_stickers_pkey" PRIMARY KEY ("user_id", "sticker_id"),
    CONSTRAINT "user_stickers_sticker_id_fkey" FOREIGN KEY ("sticker_id") REFERENCES "stickers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "user_stickers_user_id_idx" ON "user_stickers"("user_id");

CREATE TABLE "sticker_packs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "source_ref" TEXT NOT NULL,
    "album_id" TEXT,
    "result" JSONB,
    "opened_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sticker_packs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sticker_packs_user_id_source_ref_key" ON "sticker_packs"("user_id", "source_ref");
CREATE INDEX "sticker_packs_user_id_opened_at_idx" ON "sticker_packs"("user_id", "opened_at");

-- Igual que el resto: sin acceso directo desde el cliente de Supabase (solo el servidor).
ALTER TABLE "sticker_albums" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stickers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_stickers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sticker_packs" ENABLE ROW LEVEL SECURITY;

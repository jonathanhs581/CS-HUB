-- CreateTable
CREATE TABLE "auth_creds" (
    "session_id" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "updated_at" INTEGER NOT NULL,

    CONSTRAINT "auth_creds_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "auth_keys" (
    "id" SERIAL NOT NULL,
    "session_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "data" TEXT,

    CONSTRAINT "auth_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_keys_session_id_type_idx" ON "auth_keys"("session_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "auth_keys_session_id_type_key_id_key" ON "auth_keys"("session_id", "type", "key_id");

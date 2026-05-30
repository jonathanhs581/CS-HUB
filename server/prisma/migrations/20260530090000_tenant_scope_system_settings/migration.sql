ALTER TABLE "system_settings" ADD COLUMN "id" TEXT;

UPDATE "system_settings"
SET "id" = 'legacy_' || "key"
WHERE "id" IS NULL;

ALTER TABLE "system_settings" ALTER COLUMN "id" SET NOT NULL;

ALTER TABLE "system_settings" DROP CONSTRAINT "system_settings_pkey";

ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id");

DROP INDEX IF EXISTS "system_settings_tenant_id_key_idx";

CREATE UNIQUE INDEX "system_settings_tenant_id_key_key" ON "system_settings"("tenant_id", "key");

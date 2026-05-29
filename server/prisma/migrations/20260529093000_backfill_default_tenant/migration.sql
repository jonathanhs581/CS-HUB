-- Seed the default internal tenant for existing single-operator/demo data.
INSERT INTO "tenants" ("id", "name", "slug", "status", "plan", "created_at", "updated_at")
VALUES (
    '00000000-0000-0000-0000-000000000001',
    'Internal Default Tenant',
    'default',
    'active',
    'internal',
    EXTRACT(EPOCH FROM NOW())::INTEGER,
    EXTRACT(EPOCH FROM NOW())::INTEGER
)
ON CONFLICT ("slug") DO NOTHING;

-- Backfill existing tenant-owned rows to the default tenant.
UPDATE "sessions" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "contacts" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "messages" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "users" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "internal_notes" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "audit_logs" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "canned_responses" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "system_settings" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "ticket_history" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "agent_state_logs" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "auth_creds" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;
UPDATE "auth_keys" SET "tenant_id" = '00000000-0000-0000-0000-000000000001' WHERE "tenant_id" IS NULL;

-- Guardrail: this migration should leave no tenant-owned existing rows without a tenant.
DO $$
DECLARE
    null_count INTEGER;
BEGIN
    SELECT
        (SELECT COUNT(*) FROM "sessions" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "contacts" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "messages" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "users" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "internal_notes" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "audit_logs" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "canned_responses" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "system_settings" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "ticket_history" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "agent_state_logs" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "auth_creds" WHERE "tenant_id" IS NULL) +
        (SELECT COUNT(*) FROM "auth_keys" WHERE "tenant_id" IS NULL)
    INTO null_count;

    IF null_count > 0 THEN
        RAISE EXCEPTION 'Default tenant backfill failed: % tenant-owned rows still have NULL tenant_id', null_count;
    END IF;
END $$;

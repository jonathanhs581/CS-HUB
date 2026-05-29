-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "plan" TEXT DEFAULT 'pilot',
    "created_at" INTEGER NOT NULL,
    "updated_at" INTEGER,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "tenant_id" TEXT,
ADD COLUMN "platform_role" TEXT;

-- AlterTable
ALTER TABLE "internal_notes" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "canned_responses" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "system_settings" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "ticket_history" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "agent_state_logs" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "auth_creds" ADD COLUMN "tenant_id" TEXT;

-- AlterTable
ALTER TABLE "auth_keys" ADD COLUMN "tenant_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE INDEX "tenants_status_idx" ON "tenants"("status");

-- CreateIndex
CREATE INDEX "sessions_tenant_id_status_idx" ON "sessions"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "contacts_tenant_id_session_id_ticket_status_last_timestamp_idx" ON "contacts"("tenant_id", "session_id", "ticket_status", "last_timestamp");

-- CreateIndex
CREATE INDEX "contacts_tenant_id_assigned_to_ticket_status_idx" ON "contacts"("tenant_id", "assigned_to", "ticket_status");

-- CreateIndex
CREATE INDEX "contacts_tenant_id_ticket_number_idx" ON "contacts"("tenant_id", "ticket_number");

-- CreateIndex
CREATE INDEX "messages_tenant_id_session_id_remote_jid_timestamp_idx" ON "messages"("tenant_id", "session_id", "remote_jid", "timestamp");

-- CreateIndex
CREATE INDEX "messages_tenant_id_timestamp_idx" ON "messages"("tenant_id", "timestamp");

-- CreateIndex
CREATE INDEX "users_tenant_id_role_status_idx" ON "users"("tenant_id", "role", "status");

-- CreateIndex
CREATE INDEX "users_platform_role_idx" ON "users"("platform_role");

-- CreateIndex
CREATE INDEX "internal_notes_tenant_id_session_id_contact_jid_idx" ON "internal_notes"("tenant_id", "session_id", "contact_jid");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "audit_logs"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_action_created_at_idx" ON "audit_logs"("tenant_id", "action", "created_at");

-- CreateIndex
CREATE INDEX "canned_responses_tenant_id_category_idx" ON "canned_responses"("tenant_id", "category");

-- CreateIndex
CREATE INDEX "system_settings_tenant_id_key_idx" ON "system_settings"("tenant_id", "key");

-- CreateIndex
CREATE INDEX "ticket_history_tenant_id_closed_at_idx" ON "ticket_history"("tenant_id", "closed_at");

-- CreateIndex
CREATE INDEX "ticket_history_tenant_id_session_id_jid_idx" ON "ticket_history"("tenant_id", "session_id", "jid");

-- CreateIndex
CREATE INDEX "ticket_history_tenant_id_ticket_number_idx" ON "ticket_history"("tenant_id", "ticket_number");

-- CreateIndex
CREATE INDEX "agent_state_logs_tenant_id_user_id_changed_at_idx" ON "agent_state_logs"("tenant_id", "user_id", "changed_at");

-- CreateIndex
CREATE INDEX "auth_creds_tenant_id_session_id_idx" ON "auth_creds"("tenant_id", "session_id");

-- CreateIndex
CREATE INDEX "auth_keys_tenant_id_session_id_type_idx" ON "auth_keys"("tenant_id", "session_id", "type");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_notes" ADD CONSTRAINT "internal_notes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canned_responses" ADD CONSTRAINT "canned_responses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_history" ADD CONSTRAINT "ticket_history_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_state_logs" ADD CONSTRAINT "agent_state_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_creds" ADD CONSTRAINT "auth_creds_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_keys" ADD CONSTRAINT "auth_keys_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

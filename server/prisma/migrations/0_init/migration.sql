-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'disconnected',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contacts" (
    "id" SERIAL NOT NULL,
    "session_id" TEXT NOT NULL,
    "jid" TEXT NOT NULL,
    "name" TEXT DEFAULT '',
    "last_message" TEXT DEFAULT '',
    "last_timestamp" INTEGER DEFAULT 0,
    "unread_count" INTEGER DEFAULT 0,
    "assigned_to" TEXT,
    "tag" TEXT,
    "priority" TEXT DEFAULT 'normal',
    "assigned_at" INTEGER,
    "ticket_status" TEXT DEFAULT 'open',
    "ticket_number" TEXT,
    "ticket_opened_at" INTEGER,
    "first_responded_at" INTEGER,
    "channel" TEXT DEFAULT 'whatsapp',

    CONSTRAINT "contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" SERIAL NOT NULL,
    "session_id" TEXT NOT NULL,
    "remote_jid" TEXT NOT NULL,
    "sender" TEXT DEFAULT '',
    "message_text" TEXT DEFAULT '',
    "timestamp" INTEGER NOT NULL,
    "is_from_me" INTEGER DEFAULT 0,
    "message_id" TEXT DEFAULT '',
    "media_url" TEXT,
    "media_type" TEXT,
    "media_filename" TEXT,
    "media_size" INTEGER,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "clerk_user_id" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'unset',
    "status" TEXT NOT NULL DEFAULT 'offline',
    "created_at" INTEGER NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "internal_notes" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "contact_jid" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" INTEGER NOT NULL,

    CONSTRAINT "internal_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "user_name" TEXT NOT NULL,
    "user_role" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" TEXT,
    "target_label" TEXT,
    "detail" TEXT,
    "ip_address" TEXT,
    "created_at" INTEGER NOT NULL,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "canned_responses" (
    "id" TEXT NOT NULL,
    "session_id" TEXT,
    "title" TEXT NOT NULL,
    "shortcut" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "category" TEXT DEFAULT 'umum',
    "created_by_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" INTEGER NOT NULL,

    CONSTRAINT "canned_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_by" TEXT,
    "updated_at" INTEGER,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ticket_history" (
    "id" TEXT NOT NULL,
    "ticket_number" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "jid" TEXT NOT NULL,
    "contact_name" TEXT,
    "assigned_to" TEXT,
    "assigned_name" TEXT,
    "opened_at" INTEGER NOT NULL,
    "closed_at" INTEGER NOT NULL,
    "closed_by" TEXT,
    "closed_by_name" TEXT,

    CONSTRAINT "ticket_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_state_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "changed_at" INTEGER NOT NULL,

    CONSTRAINT "agent_state_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contacts_ticket_number_key" ON "contacts"("ticket_number");

-- CreateIndex
CREATE INDEX "contacts_session_id_idx" ON "contacts"("session_id");

-- CreateIndex
CREATE INDEX "contacts_assigned_to_idx" ON "contacts"("assigned_to");

-- CreateIndex
CREATE INDEX "contacts_ticket_status_idx" ON "contacts"("ticket_status");

-- CreateIndex
CREATE INDEX "contacts_last_timestamp_idx" ON "contacts"("last_timestamp");

-- CreateIndex
CREATE INDEX "contacts_assigned_to_ticket_status_idx" ON "contacts"("assigned_to", "ticket_status");

-- CreateIndex
CREATE INDEX "contacts_ticket_number_idx" ON "contacts"("ticket_number");

-- CreateIndex
CREATE UNIQUE INDEX "contacts_session_id_jid_key" ON "contacts"("session_id", "jid");

-- CreateIndex
CREATE INDEX "messages_session_id_remote_jid_idx" ON "messages"("session_id", "remote_jid");

-- CreateIndex
CREATE INDEX "messages_session_id_remote_jid_timestamp_idx" ON "messages"("session_id", "remote_jid", "timestamp");

-- CreateIndex
CREATE INDEX "messages_timestamp_idx" ON "messages"("timestamp");

-- CreateIndex
CREATE INDEX "messages_is_from_me_timestamp_idx" ON "messages"("is_from_me", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "users_clerk_user_id_key" ON "users"("clerk_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_status_idx" ON "users"("role", "status");

-- CreateIndex
CREATE INDEX "internal_notes_session_id_contact_jid_idx" ON "internal_notes"("session_id", "contact_jid");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "canned_responses_shortcut_key" ON "canned_responses"("shortcut");

-- CreateIndex
CREATE INDEX "canned_responses_category_idx" ON "canned_responses"("category");

-- CreateIndex
CREATE INDEX "ticket_history_ticket_number_idx" ON "ticket_history"("ticket_number");

-- CreateIndex
CREATE INDEX "ticket_history_session_id_jid_idx" ON "ticket_history"("session_id", "jid");

-- CreateIndex
CREATE INDEX "ticket_history_closed_at_idx" ON "ticket_history"("closed_at");

-- CreateIndex
CREATE INDEX "agent_state_logs_user_id_changed_at_idx" ON "agent_state_logs"("user_id", "changed_at");

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_notes" ADD CONSTRAINT "internal_notes_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


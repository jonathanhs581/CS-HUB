-- CreateIndex
CREATE INDEX "contacts_session_id_ticket_status_last_timestamp_idx" ON "contacts"("session_id", "ticket_status", "last_timestamp");

-- CreateIndex
CREATE INDEX "contacts_assigned_to_session_id_ticket_status_last_timestam_idx" ON "contacts"("assigned_to", "session_id", "ticket_status", "last_timestamp");

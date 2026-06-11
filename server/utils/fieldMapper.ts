import type { Contact, Message, TicketHistory } from '@prisma/client'

type ContactWithSession = Contact & { session?: { name: string } | null }

export function mapContact(c: ContactWithSession | null) {
  if (!c) return null
  return {
    id: c.id,
    session_id: c.sessionId,
    jid: c.jid,
    name: c.name,
    last_message: c.lastMessage,
    last_timestamp: c.lastTimestamp,
    unread_count: c.unreadCount,
    assigned_to: c.assignedTo,
    tag: c.tag,
    priority: c.priority,
    assigned_at: c.assignedAt,
    ticket_status: c.ticketStatus,
    ticket_number: c.ticketNumber,
    ticket_opened_at: c.ticketOpenedAt,
    session_name: c.session?.name ?? undefined,
  }
}

export function mapMessage(m: Message | null) {
  if (!m) return null
  return {
    id: m.id,
    session_id: m.sessionId,
    remote_jid: m.remoteJid,
    sender: m.sender,
    message_text: m.messageText,
    timestamp: m.timestamp,
    is_from_me: m.isFromMe,
    message_id: m.messageId,
    media_url: m.mediaUrl,
    media_type: m.mediaType,
    media_filename: m.mediaFilename,
    media_size: m.mediaSize,
  }
}

export function mapTicketHistory(t: TicketHistory | null) {
  if (!t) return null
  return {
    id: t.id,
    ticket_number: t.ticketNumber,
    session_id: t.sessionId,
    jid: t.jid,
    contact_name: t.contactName,
    assigned_to: t.assignedTo,
    assigned_name: t.assignedName,
    opened_at: t.openedAt,
    closed_at: t.closedAt,
    closed_by: t.closedBy,
    closed_by_name: t.closedByName,
  }
}

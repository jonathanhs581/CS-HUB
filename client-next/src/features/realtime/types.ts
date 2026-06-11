import type { AppUserStatus } from '@/features/auth/types'
import type { Contact } from '@/features/sessions/types'

export type NewMessageEvent = {
  sessionId: string
  remoteJid: string
  sender?: string | null
  messageText?: string | null
  timestamp?: number | null
  isFromMe?: boolean | number | null
  messageId?: string | null
  mediaUrl?: string | null
  mediaType?: string | null
  mediaFilename?: string | null
  mediaSize?: number | null
}

export type MessageSentEvent = {
  sessionId: string
  remoteJid: string
  messageText: string
  timestamp: number
  messageId: string
  isFromMe: true
}

export type MessageErrorEvent = {
  error?: string
}

export type ConnectionStatusEvent = {
  sessionId: string
  status: string
}

export type HistorySyncEvent = {
  sessionId?: string
}

export type UnreadUpdateEvent = {
  sessionId?: string
  remoteJid?: string
  unreadCount?: number
} | null

export type ContactAssignedEvent = {
  sessionId: string
  jid: string
  assignedTo?: { id: string; name: string } | null
  fullContact?: Contact | null
}

export type ContactTaggedEvent = {
  sessionId: string
  jid: string
  tag?: string | null
}

export type TicketClosedEvent = {
  sessionId: string
  jid: string
  ticketNumber?: string
}

export type QrEvent = {
  sessionId: string
  qr: string
}

export type UserStatusUpdateEvent = {
  changedAt?: number | null
  name?: string
  status: AppUserStatus
  userId: string
}

export type RoleChangedEvent = {
  oldRole?: string
  userId: string
  newRole: string
}

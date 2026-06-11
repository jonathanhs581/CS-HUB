export type SessionStatus = 'connected' | 'connecting' | 'scanning' | 'disconnected'

export type Session = {
  id: string
  name: string
  status: SessionStatus | string
  createdAt?: string
}

export type TicketStatus = 'open' | 'closed'

export type ContactTag =
  | 'billing'
  | 'technical'
  | 'complaint'
  | 'refund'
  | 'general'
  | 'urgent'
  | string

export type Contact = {
  id?: string
  session_id: string
  jid: string
  name?: string | null
  last_message?: string | null
  last_timestamp?: number | null
  unread_count?: number | null
  assigned_to?: string | null
  tag?: ContactTag | null
  priority?: string | null
  assigned_at?: number | null
  ticket_status?: TicketStatus | string | null
  ticket_number?: string | null
  ticket_opened_at?: number | null
  session_name?: string | null
}

export type PaginatedResponse<T> = {
  data: T[]
  meta: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

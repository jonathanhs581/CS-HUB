import type { AppUserStatus } from '@/features/auth/types'

export type MonitoringDays = 0 | 7 | 30

export type MonitoringSessionSummary = {
  contact_count: number
  id: string
  name: string
  status: string
  unread_count: number
}

export type MonitoringOverview = {
  busy_agents: number
  closed_tickets_today: number
  offline_agents: number
  online_agents: number
  sessions: MonitoringSessionSummary[]
  total_agents: number
  total_chats_today: number
  total_unread: number
  unassigned_chats: number
  urgent_chats: number
}

export type MonitoringAgentTicket = {
  jid: string
  last_message: string | null
  name: string | null
  session_id?: string
  session_name: string
  tag: string | null
  unread_count: number
}

export type MonitoringAgent = {
  avg_response_time: number | null
  closed_count: number
  id: string
  last_active_at: number | null
  max_tickets: number
  name: string
  status: AppUserStatus
  status_changed_at: number | null
  ticket_count: number
  tickets: MonitoringAgentTicket[]
  unread_count: number
}

export type MonitoringQueueItem = {
  jid: string
  last_message: string | null
  last_timestamp: number | null
  name: string | null
  session_id: string
  session_name: string | null
  tag: string | null
  unread_count: number
  waiting_minutes: number
}

export type MonitoringQueueResponse = {
  data: MonitoringQueueItem[]
  meta: {
    limit: number
    page: number
    total: number
    totalPages: number
  }
}

export type MonitoringActivity = {
  agent_name: string
  contact_name: string
  detail: string
  id: string
  message_text?: string | null
  timestamp: number
  type: 'assign' | 'message' | 'reply' | 'status' | 'system' | string
}

export type AssignQueueTicketInput = {
  agentId: string
  jid: string
  sessionId: string
}

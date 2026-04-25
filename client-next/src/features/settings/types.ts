import type { AppUserStatus } from '@/features/auth/types'

export type ApiSystemSettings = {
  auto_assign_enabled?: boolean
  max_tickets_per_agent?: number
  sla_yellow_mins?: number
  sla_red_mins?: number
}

export type SystemSettings = {
  autoAssignEnabled: boolean
  maxTicketsPerAgent: number
  slaYellowMins: number
  slaRedMins: number
}

export type SlaSettings = {
  slaYellowMins: number
  slaRedMins: number
}

export type ApiAgentWorkload = {
  id: string
  max_tickets: number
  name: string
  status: AppUserStatus
  ticket_count: number
}

export type ApiAgentWorkloadResponse = {
  agents: ApiAgentWorkload[]
  unassigned_count: number
}

export type AgentWorkload = {
  id: string
  maxTickets: number
  name: string
  status: AppUserStatus
  ticketCount: number
}

export type AgentWorkloadResponse = {
  agents: AgentWorkload[]
  unassignedCount: number
}

export type UpdateSystemSettingsInput = Partial<SystemSettings>

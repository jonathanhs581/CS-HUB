import type {
  AgentWorkload,
  AgentWorkloadResponse,
  ApiAgentWorkload,
  ApiAgentWorkloadResponse,
  ApiSystemSettings,
  SlaSettings,
  SystemSettings,
  UpdateSystemSettingsInput,
} from './types'

export function mapSystemSettings(
  settings: ApiSystemSettings,
): SystemSettings {
  return {
    autoAssignEnabled: settings.auto_assign_enabled ?? true,
    maxTicketsPerAgent: settings.max_tickets_per_agent ?? 20,
    slaRedMins: settings.sla_red_mins ?? 60,
    slaYellowMins: settings.sla_yellow_mins ?? 15,
  }
}

export function mapSlaSettings(settings: ApiSystemSettings): SlaSettings {
  return {
    slaRedMins: settings.sla_red_mins ?? 60,
    slaYellowMins: settings.sla_yellow_mins ?? 15,
  }
}

export function mapAgentWorkload(agent: ApiAgentWorkload): AgentWorkload {
  return {
    id: agent.id,
    maxTickets: agent.max_tickets,
    name: agent.name,
    status: agent.status,
    ticketCount: agent.ticket_count,
  }
}

export function mapAgentWorkloadResponse(
  response: ApiAgentWorkloadResponse,
): AgentWorkloadResponse {
  return {
    agents: Array.isArray(response.agents)
      ? response.agents.map(mapAgentWorkload)
      : [],
    unassignedCount: response.unassigned_count ?? 0,
  }
}

export function toApiSettingsInput(input: UpdateSystemSettingsInput) {
  return {
    auto_assign_enabled: input.autoAssignEnabled,
    max_tickets_per_agent: input.maxTicketsPerAgent,
    sla_red_mins: input.slaRedMins,
    sla_yellow_mins: input.slaYellowMins,
  }
}

export function getWorkloadPercent(ticketCount: number, maxTickets: number) {
  if (maxTickets <= 0) return 0

  return Math.min(100, Math.round((ticketCount / maxTickets) * 100))
}

export function getWorkloadTone(ticketCount: number, maxTickets: number) {
  const percent = getWorkloadPercent(ticketCount, maxTickets)

  if (percent > 80) return 'bg-destructive'
  if (percent > 50) return 'bg-amber-500'

  return 'bg-primary'
}

import type { AppUserStatus } from '@/features/auth/types'

export type ExecutiveChannel = 'all' | 'whatsapp'

export type FrtMetric = {
  formatted: string
  seconds: number | null
  trendPercent: number | null
  yesterdaySeconds: number | null
}

export type ActiveAgent = {
  avatarInitial: string
  id: string
  name: string
  status: AppUserStatus
}

export type ActiveAgentsMetric = {
  agents: ActiveAgent[]
  online: number
  total: number
}

export type HourlyTrafficBucket = {
  count: number
  hour: number
}

export type TicketResolutionMetric = {
  closed: number
  open: number
  pending: number
}

export type AgentLeaderboardRow = {
  avgFRT: {
    formatted: string
    seconds: number | null
  }
  id: string
  name: string
  status: AppUserStatus
  ticketsHandled: number
  totalClosed: number
}

export type ExecutiveDashboardSummary = {
  activeAgents: ActiveAgentsMetric
  agentLeaderboard: AgentLeaderboardRow[]
  avgFRT: FrtMetric
  hourlyTraffic: HourlyTrafficBucket[]
  liveQueue: number
  slaBreached: number
  slaNear: number
  slaRedMins: number
  slaYellowMins: number
  ticketResolution: TicketResolutionMetric
}

export type ExecutiveDashboardFilters = {
  channel: ExecutiveChannel
  date: string
}

export type LeaderboardSortKey =
  | 'avgFRT'
  | 'name'
  | 'ticketsHandled'
  | 'totalClosed'

export type SortDirection = 'asc' | 'desc'

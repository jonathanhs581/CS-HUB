import { format } from 'date-fns'

import type {
  AgentLeaderboardRow,
  ExecutiveDashboardSummary,
  LeaderboardSortKey,
  SortDirection,
  TicketResolutionMetric,
} from './types'

export function getTodayInputValue() {
  return format(new Date(), 'yyyy-MM-dd')
}

export function getTrendLabel(trendPercent: number | null) {
  if (trendPercent == null) return 'No trend data'

  const direction = trendPercent <= 0 ? 'down' : 'up'

  return `${direction} ${Math.abs(trendPercent)}% vs yesterday`
}

export function getTrendTone(trendPercent: number | null) {
  if (trendPercent == null) return 'text-muted-foreground'

  return trendPercent <= 0 ? 'text-primary' : 'text-destructive'
}

export function getStatusTone(status: string) {
  if (status === 'online') return 'bg-primary'
  if (status === 'away' || status === 'lunch' || status === 'dinner') {
    return 'bg-amber-500'
  }

  return 'bg-muted-foreground'
}

export function getResolutionData(resolution: TicketResolutionMetric) {
  return [
    { name: 'Open', value: resolution.open },
    { name: 'Closed', value: resolution.closed },
    { name: 'Pending', value: resolution.pending },
  ].filter((item) => item.value > 0)
}

export function sortLeaderboard({
  direction,
  rows,
  sortKey,
}: {
  direction: SortDirection
  rows: AgentLeaderboardRow[]
  sortKey: LeaderboardSortKey
}) {
  return [...rows].sort((firstRow, secondRow) => {
    let firstValue: number | string
    let secondValue: number | string

    if (sortKey === 'name') {
      firstValue = firstRow.name.toLowerCase()
      secondValue = secondRow.name.toLowerCase()
    } else if (sortKey === 'avgFRT') {
      firstValue = firstRow.avgFRT.seconds ?? 999999
      secondValue = secondRow.avgFRT.seconds ?? 999999
    } else {
      firstValue = firstRow[sortKey] ?? 0
      secondValue = secondRow[sortKey] ?? 0
    }

    if (firstValue < secondValue) return direction === 'asc' ? -1 : 1
    if (firstValue > secondValue) return direction === 'asc' ? 1 : -1

    return 0
  })
}

function escapeCsvValue(value: string | number | null | undefined) {
  const normalizedValue = value == null ? '' : String(value)

  return `"${normalizedValue.replace(/"/g, '""')}"`
}

export function createLeaderboardCsv(summary: ExecutiveDashboardSummary) {
  const rows = [
    ['Agent', 'Status', 'Tickets Handled', 'Avg FRT', 'Total Closed'],
    ...summary.agentLeaderboard.map((agent) => [
      agent.name,
      agent.status,
      agent.ticketsHandled,
      agent.avgFRT.formatted,
      agent.totalClosed,
    ]),
  ]

  return rows.map((row) => row.map(escapeCsvValue).join(',')).join('\n')
}

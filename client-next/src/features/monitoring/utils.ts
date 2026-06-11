import { format, formatDistanceStrict, formatDistanceToNowStrict } from 'date-fns'

import type { MonitoringActivity, MonitoringQueueItem } from './types'

export const monitoringDayOptions = [
  { label: '30 days', value: 30 },
  { label: '7 days', value: 7 },
  { label: 'All', value: 0 },
] as const

export function formatMonitoringTime(timestamp: number | null | undefined) {
  if (!timestamp) return 'N/A'

  return formatDistanceToNowStrict(new Date(timestamp * 1000), {
    addSuffix: true,
  })
}

export function formatMonitoringDuration(
  timestamp: number | null | undefined,
  nowMs = Date.now(),
) {
  if (!timestamp) return 'N/A'

  return formatDistanceStrict(new Date(timestamp * 1000), new Date(nowMs))
}

export function formatActivityTime(activity: MonitoringActivity) {
  return format(new Date(activity.timestamp * 1000), 'HH:mm')
}

export function formatWaitingMinutes(item: MonitoringQueueItem) {
  const minutes = item.waiting_minutes

  if (minutes <= 0) return 'Just now'
  if (minutes > 43200) return '-'
  if (minutes < 60) return `${minutes} min`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr`

  return `${Math.floor(minutes / 1440)} day`
}

export function getDisplayContactName({
  jid,
  name,
}: {
  jid: string
  name: string | null
}) {
  return name || jid.split('@')[0] || jid
}

export function getTicketCapacityTone(ticketCount: number, maxTickets: number) {
  const percent = maxTickets > 0 ? (ticketCount / maxTickets) * 100 : 0
  if (percent >= 90) return 'bg-destructive'
  if (percent >= 60) return 'bg-amber-500'

  return 'bg-primary'
}

export function getActivityTone(type: MonitoringActivity['type']) {
  if (type === 'message') return 'text-sky-700'
  if (type === 'status') return 'text-amber-700'
  if (type === 'assign') return 'text-primary'
  if (type === 'reply') return 'text-violet-700'

  return 'text-muted-foreground'
}

export function getStatusTone(status: string) {
  if (status === 'online') return 'bg-primary'
  if (status === 'away') return 'bg-amber-500'
  if (status === 'lunch') return 'bg-orange-500'
  if (status === 'dinner') return 'bg-violet-500'

  return 'bg-muted-foreground'
}

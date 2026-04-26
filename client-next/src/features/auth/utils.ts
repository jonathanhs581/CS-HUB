import { formatDistanceStrict } from 'date-fns'

import type { AppUserStatus } from './types'

export const statusLabels: Record<AppUserStatus, string> = {
  away: 'Away',
  dinner: 'Dinner',
  lunch: 'Lunch',
  offline: 'Offline',
  online: 'Online',
}

export function formatStatusDuration(
  statusChangedAt: number | null | undefined,
  nowMs = Date.now(),
) {
  if (!statusChangedAt) return null

  return formatDistanceStrict(new Date(statusChangedAt * 1000), new Date(nowMs))
}

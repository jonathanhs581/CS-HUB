import { useQuery } from '@tanstack/react-query'

import {
  getMonitoringActivity,
  getMonitoringAgents,
  getMonitoringOverview,
  getMonitoringQueue,
} from './services'
import type { MonitoringDays } from './types'

export const monitoringOverviewQueryKey = (days: MonitoringDays) =>
  ['monitoring', 'overview', { days }] as const

export const monitoringAgentsQueryKey = ['monitoring', 'agents'] as const

export const monitoringQueueQueryKey = ({
  days,
  page,
}: {
  days: MonitoringDays
  page: number
}) => ['monitoring', 'queue', { days, page }] as const

export const monitoringActivityQueryKey = ['monitoring', 'activity'] as const

export function useMonitoringOverviewQuery(days: MonitoringDays) {
  return useQuery({
    queryFn: () => getMonitoringOverview({ days }),
    queryKey: monitoringOverviewQueryKey(days),
    refetchInterval: 30000,
  })
}

export function useMonitoringAgentsQuery() {
  return useQuery({
    queryFn: getMonitoringAgents,
    queryKey: monitoringAgentsQueryKey,
    refetchInterval: 30000,
  })
}

export function useMonitoringQueueQuery({
  days,
  page,
}: {
  days: MonitoringDays
  page: number
}) {
  return useQuery({
    queryFn: () => getMonitoringQueue({ days, page }),
    queryKey: monitoringQueueQueryKey({ days, page }),
    refetchInterval: 15000,
  })
}

export function useMonitoringActivityQuery() {
  return useQuery({
    queryFn: getMonitoringActivity,
    queryKey: monitoringActivityQueryKey,
    refetchInterval: 30000,
  })
}

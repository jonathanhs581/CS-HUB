import { useQuery } from '@tanstack/react-query'

import {
  getAgentWorkload,
  getSlaSettings,
  getSystemSettings,
} from './services'

export const systemSettingsQueryKey = ['settings'] as const
export const slaSettingsQueryKey = ['settings', 'sla'] as const
export const agentWorkloadQueryKey = ['settings', 'agents', 'workload'] as const

export function useSystemSettingsQuery() {
  return useQuery({
    queryFn: getSystemSettings,
    queryKey: systemSettingsQueryKey,
  })
}

export function useSlaSettingsQuery() {
  return useQuery({
    queryFn: getSlaSettings,
    queryKey: slaSettingsQueryKey,
  })
}

export function useAgentWorkloadQuery() {
  return useQuery({
    queryFn: getAgentWorkload,
    queryKey: agentWorkloadQueryKey,
    refetchInterval: 30000,
  })
}

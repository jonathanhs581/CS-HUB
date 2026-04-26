import { apiClient } from '@/lib/api-client'

import type {
  AgentWorkloadResponse,
  ApiAgentWorkloadResponse,
  ApiSystemSettings,
  SlaSettings,
  SystemSettings,
  UpdateSystemSettingsInput,
} from './types'
import {
  mapAgentWorkloadResponse,
  mapSlaSettings,
  mapSystemSettings,
  toApiSettingsInput,
} from './utils'

export async function getSystemSettings(): Promise<SystemSettings> {
  const response = await apiClient.get<ApiSystemSettings>('/settings')

  return mapSystemSettings(response.data)
}

export async function getSlaSettings(): Promise<SlaSettings> {
  const response = await apiClient.get<ApiSystemSettings>('/settings/sla')

  return mapSlaSettings(response.data)
}

export async function updateSystemSettings(
  input: UpdateSystemSettingsInput,
): Promise<SystemSettings> {
  const response = await apiClient.patch<ApiSystemSettings>(
    '/settings',
    toApiSettingsInput(input),
  )

  return mapSystemSettings(response.data)
}

export async function getAgentWorkload(): Promise<AgentWorkloadResponse> {
  const response =
    await apiClient.get<ApiAgentWorkloadResponse>('/settings/agents/workload')

  return mapAgentWorkloadResponse(response.data)
}

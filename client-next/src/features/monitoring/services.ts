import { apiClient } from '@/lib/api-client'

import type {
  AssignQueueTicketInput,
  MonitoringActivity,
  MonitoringAgent,
  MonitoringDays,
  MonitoringOverview,
  MonitoringQueueResponse,
} from './types'

export async function getMonitoringOverview({
  days,
}: {
  days: MonitoringDays
}): Promise<MonitoringOverview> {
  const response = await apiClient.get<MonitoringOverview>('/monitoring/overview', {
    params: { days },
  })

  return response.data
}

export async function getMonitoringAgents(): Promise<MonitoringAgent[]> {
  const response = await apiClient.get<MonitoringAgent[]>('/monitoring/agents')

  return Array.isArray(response.data) ? response.data : []
}

export async function getMonitoringQueue({
  days,
  page = 1,
  limit = 50,
}: {
  days: MonitoringDays
  limit?: number
  page?: number
}): Promise<MonitoringQueueResponse> {
  const response = await apiClient.get<MonitoringQueueResponse>(
    '/monitoring/queue',
    {
      params: { days, limit, page },
    },
  )

  return response.data
}

export async function getMonitoringActivity(): Promise<MonitoringActivity[]> {
  const response = await apiClient.get<MonitoringActivity[]>('/monitoring/activity')

  return Array.isArray(response.data) ? response.data : []
}

export async function resetMonitoringUnread() {
  const response = await apiClient.post<{ message: string; success: true }>(
    '/monitoring/reset-unread',
  )

  return response.data
}

export async function assignQueueTicket({
  agentId,
  jid,
  sessionId,
}: AssignQueueTicketInput) {
  const response = await apiClient.patch<{ success?: true }>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/assign`,
    { assigned_to: agentId },
  )

  return response.data
}

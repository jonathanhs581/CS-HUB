import { apiClient } from '@/lib/api-client'

import type {
  ApiAuditLogsResponse,
  AuditLogFilters,
  AuditLogsResponse,
} from './types'
import {
  ALL_ACTIONS_VALUE,
  ALL_USERS_VALUE,
  AUDIT_LOG_PAGE_SIZE,
  mapAuditLogsResponse,
  toAuditTimestamp,
} from './utils'

export async function listAuditLogs(
  filters: AuditLogFilters,
): Promise<AuditLogsResponse> {
  const params = new URLSearchParams({
    limit: String(AUDIT_LOG_PAGE_SIZE),
    page: String(filters.page),
  })
  const fromTimestamp = toAuditTimestamp(filters.dateFrom, false)
  const toTimestamp = toAuditTimestamp(filters.dateTo, true)

  if (filters.action !== ALL_ACTIONS_VALUE) {
    params.set('action', filters.action)
  }

  if (filters.userId !== ALL_USERS_VALUE) {
    params.set('userId', filters.userId)
  }

  if (fromTimestamp) {
    params.set('from', String(fromTimestamp))
  }

  if (toTimestamp) {
    params.set('to', String(toTimestamp))
  }

  const response = await apiClient.get<ApiAuditLogsResponse>(
    `/audit-logs?${params.toString()}`,
  )

  return mapAuditLogsResponse(response.data)
}

export async function listAuditActions(): Promise<string[]> {
  const response = await apiClient.get<string[]>('/audit-logs/actions')

  return Array.isArray(response.data) ? response.data : []
}

import { useQuery } from '@tanstack/react-query'

import { listAuditActions, listAuditLogs } from './services'

export const auditActionsQueryKey = ['audit-logs', 'actions'] as const

export function auditLogsQueryKey({
  action,
  dateFrom,
  dateTo,
  page,
  userId,
}: {
  action: string
  dateFrom: string
  dateTo: string
  page: number
  userId: string
}) {
  return [
    'audit-logs',
    'list',
    { action, dateFrom, dateTo, page, userId },
  ] as const
}

export function useAuditLogsQuery({
  action,
  dateFrom,
  dateTo,
  page,
  userId,
}: {
  action: string
  dateFrom: string
  dateTo: string
  page: number
  userId: string
}) {
  return useQuery({
    queryFn: () =>
      listAuditLogs({
        action,
        dateFrom,
        dateTo,
        page,
        userId,
      }),
    queryKey: auditLogsQueryKey({
      action,
      dateFrom,
      dateTo,
      page,
      userId,
    }),
    refetchInterval: 30000,
  })
}

export function useAuditActionsQuery() {
  return useQuery({
    queryFn: listAuditActions,
    queryKey: auditActionsQueryKey,
  })
}

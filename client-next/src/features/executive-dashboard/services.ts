import { apiClient } from '@/lib/api-client'

import type {
  ExecutiveChannel,
  ExecutiveDashboardSummary,
} from './types'

export async function getExecutiveDashboardSummary({
  channel,
  date,
}: {
  channel: ExecutiveChannel
  date: string
}): Promise<ExecutiveDashboardSummary> {
  const response = await apiClient.get<ExecutiveDashboardSummary>(
    '/dashboard/summary',
    {
      params: {
        channel,
        date: date || undefined,
      },
    },
  )

  return response.data
}

export async function exportDashboardCsv({
  channel,
  date,
}: {
  channel: ExecutiveChannel
  date: string
}): Promise<void> {
  const response = await apiClient.get('/dashboard/export', {
    params: {
      channel: channel === 'all' ? undefined : channel,
      date: date || undefined,
    },
    responseType: 'blob',
  })

  const disposition = response.headers['content-disposition']
  const match = disposition?.match(/filename="(.+?)"/)
  const filename = match?.[1] ?? `cs-hub-tickets-${date || 'today'}.csv`

  const blob = new Blob([response.data as BlobPart], {
    type: 'text/csv;charset=utf-8',
  })
  const blobUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = filename
  link.click()
  URL.revokeObjectURL(blobUrl)
}

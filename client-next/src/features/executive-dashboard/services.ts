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

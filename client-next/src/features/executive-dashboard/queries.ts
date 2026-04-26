import { useQuery } from '@tanstack/react-query'

import { getExecutiveDashboardSummary } from './services'
import type { ExecutiveChannel } from './types'

export const executiveDashboardSummaryQueryKey = ({
  channel,
  date,
}: {
  channel: ExecutiveChannel
  date: string
}) => ['executive-dashboard', 'summary', { channel, date }] as const

export function useExecutiveDashboardSummaryQuery({
  channel,
  date,
}: {
  channel: ExecutiveChannel
  date: string
}) {
  return useQuery({
    queryFn: () => getExecutiveDashboardSummary({ channel, date }),
    queryKey: executiveDashboardSummaryQueryKey({ channel, date }),
    refetchInterval: 30000,
  })
}

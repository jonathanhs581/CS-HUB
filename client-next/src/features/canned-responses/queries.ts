import { useQuery } from '@tanstack/react-query'

import { listCannedResponses } from './services'

export const cannedResponsesQueryKey = ({ sessionId }: { sessionId?: string }) =>
  ['canned-responses', sessionId ?? 'all'] as const

export function useCannedResponsesQuery({ sessionId }: { sessionId?: string }) {
  return useQuery({
    queryFn: () => listCannedResponses({ sessionId }),
    queryKey: cannedResponsesQueryKey({ sessionId }),
  })
}

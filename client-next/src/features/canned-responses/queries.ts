import { useQuery } from '@tanstack/react-query'

import { listCannedResponses } from './services'

export const cannedResponsesQueryKey = ({ sessionId }: { sessionId?: string }) =>
  ['canned-responses', { sessionId: sessionId ?? null }] as const

export function useCannedResponsesQuery({ sessionId }: { sessionId?: string }) {
  return useQuery({
    queryFn: () => listCannedResponses({ sessionId }),
    queryKey: cannedResponsesQueryKey({ sessionId }),
  })
}

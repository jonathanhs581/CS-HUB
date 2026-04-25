import { useQuery } from '@tanstack/react-query'

import { listAssignedContacts, listSessions } from './services'
import type { TicketStatus } from './types'

export const sessionsQueryKey = ['sessions'] as const

export const assignedContactsQueryKey = ({
  sessionId,
  status,
}: {
  sessionId?: string
  status: TicketStatus
}) => ['sessions', sessionId ?? 'none', 'assigned-contacts', status] as const

export function useSessionsQuery() {
  return useQuery({
    queryFn: listSessions,
    queryKey: sessionsQueryKey,
    staleTime: 30_000,
  })
}

export function useAssignedContactsQuery({
  sessionId,
  status,
}: {
  sessionId?: string
  status: TicketStatus
}) {
  return useQuery({
    enabled: Boolean(sessionId),
    queryFn: () => listAssignedContacts({ sessionId, status }),
    queryKey: assignedContactsQueryKey({ sessionId, status }),
    staleTime: 15_000,
  })
}

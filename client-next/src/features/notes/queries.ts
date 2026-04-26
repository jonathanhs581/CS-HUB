import { useQuery } from '@tanstack/react-query'

import { listNotes } from './services'

export const notesQueryKey = ({
  jid,
  sessionId,
}: {
  jid?: string
  sessionId?: string
}) => ['notes', { jid: jid ?? null, sessionId: sessionId ?? null }] as const

export function useNotesQuery({
  jid,
  sessionId,
}: {
  jid?: string
  sessionId?: string
}) {
  return useQuery({
    enabled: Boolean(sessionId && jid),
    queryFn: () => listNotes({ jid: jid!, sessionId: sessionId! }),
    queryKey: notesQueryKey({ jid, sessionId }),
  })
}

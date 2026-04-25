import { useQuery } from '@tanstack/react-query'

import { listMessages } from './services'

export const messagesQueryKey = ({
  jid,
  sessionId,
}: {
  jid?: string
  sessionId?: string
}) => ['messages', sessionId ?? 'none', jid ?? 'none'] as const

export type MessagesQueryKeyParams = {
  jid: string
  sessionId: string
}

export function useMessagesQuery({
  jid,
  sessionId,
}: {
  jid?: string
  sessionId?: string
}) {
  return useQuery({
    enabled: Boolean(sessionId && jid),
    queryFn: () => listMessages({ jid: jid!, sessionId: sessionId! }),
    queryKey: messagesQueryKey({ jid, sessionId }),
  })
}
